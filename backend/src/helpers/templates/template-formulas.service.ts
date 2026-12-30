import { Inject, Injectable, Logger } from "@nestjs/common";

import { forEachLimited } from "../../common/utils/for-each-limited";
import { logError } from "../../common/utils/log-text";
import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import {
  currentOf,
  readFlowForm,
  type FlowForm,
  type FlowFormField,
} from "../config-flow/flow-form";
import { FLOW_ID_PATTERN, type ConfigEntryOf } from "../config-flow/ha-config-flows";
import { ownEntryIdOf } from "../config-flow/own-entity";
import {
  TEMPLATE_HELPERS_REPOSITORY,
  type TemplateHelpersRepository,
} from "./template-helpers.repository";
import { isTemplateKind, TEMPLATE_INTEGRATION } from "./template-kinds";

/** Dialogs open at the same time in HA while the formulas are read. */
const READ_LIMIT = 4;
/** What is not read by then is told as "not read" this time; the read goes on for the next one. */
export const READ_BUDGET_MS = 5_000;

/** What the template helpers have stored, and which of them HomeAce could not read. */
export type TemplateFormulas = {
  /** Every value of the helper's dialog (templates, actions), by entity ID. */
  stored: Map<string, unknown[]>;
  /** Entity IDs HA did not answer for, or not in time: what they use is not known. */
  failed: string[];
};

type TemplateHelper = { entityId: string; entryId: string; modifiedAt?: number };

/**
 * What every template helper has stored: its templates and actions, for who asks "who uses this
 * entity" (0.18, Fund 201). HA hands them out only in the helper's own options dialog, so for each
 * helper that dialog is opened, read and closed again; nothing is ever submitted. A read is kept
 * until HA says the helper changed (`modified_at` of its config entry), so a second question costs
 * one short list. Not part of the home snapshot on purpose: the lists of the app must not wait for
 * it, and areas, sorting and batteries go without template helpers.
 *
 * Template entities from YAML files are not in it: HA hands their formulas out nowhere.
 */
@Injectable()
export class TemplateFormulasService {
  private readonly logger = new Logger(TemplateFormulasService.name);
  /** By config entry and its last change; a read in progress is shared. */
  private readonly kept = new Map<string, Promise<unknown[]>>();

  constructor(
    @Inject(TEMPLATE_HELPERS_REPOSITORY)
    private readonly templates: Pick<
      TemplateHelpersRepository,
      "templateEntries" | "openOptions" | "closeOptions"
    >,
  ) {}

  /** The stored values of every template helper in the registry, disabled ones too. Never throws. */
  async of(registry: readonly HaEntityRegistryEntry[]): Promise<TemplateFormulas> {
    // Without a template entity there is nothing to ask HA for
    const candidates = registry.filter((entry) => entry.platform === TEMPLATE_INTEGRATION);
    if (candidates.length === 0) return { stored: new Map(), failed: [] };

    let entries: ConfigEntryOf[];
    try {
      entries = await this.templates.templateEntries();
    } catch (error) {
      this.logger.warn(`Template helpers not listed: ${logError(error)}`);
      const failed = candidates.filter((entry) => entry.config_entry_id !== null);
      return { stored: new Map(), failed: failed.map((entry) => entry.entity_id) };
    }

    const helpers = helpersIn({ registry: candidates, entries });
    this.keepOnly(new Set(helpers.map(keyOf)));
    return this.readAll(helpers);
  }

  private async readAll(helpers: readonly TemplateHelper[]): Promise<TemplateFormulas> {
    const read = new Map<string, unknown[]>();
    const reading = forEachLimited({
      items: helpers,
      limit: READ_LIMIT,
      task: async (helper) => {
        try {
          read.set(helper.entityId, await this.valuesOf(helper));
        } catch (error) {
          this.logger.warn(`Template helper ${helper.entityId} not read: ${logError(error)}`);
        }
      },
    });
    await withinBudget(reading);

    // A copy: a late read must not change an answer already given
    const stored = new Map(read);
    const failed = helpers.map((helper) => helper.entityId).filter((id) => !stored.has(id));
    return { stored, failed };
  }

  /** @throws What HA's answer failed with; such a read is not kept. */
  private valuesOf(helper: TemplateHelper): Promise<unknown[]> {
    const key = keyOf(helper);
    const kept = this.kept.get(key);
    if (kept) return kept;

    const reading = this.readValues(helper);
    this.kept.set(key, reading);
    const drop = (): void => {
      if (this.kept.get(key) === reading) this.kept.delete(key);
    };
    // Without a time of the last change nobody could tell that the read is out of date
    reading.then(() => helper.modifiedAt === undefined && drop(), drop);
    return reading;
  }

  /** Opens the helper's dialog, reads its form and always closes it. */
  private async readValues({ entityId, entryId }: TemplateHelper): Promise<unknown[]> {
    const step = await this.templates.openOptions(entryId);
    const flowId = step.flow_id;
    if (typeof flowId !== "string" || !FLOW_ID_PATTERN.test(flowId)) {
      throw new Error("HA's answer has no flow ID");
    }

    try {
      if (step.handler !== entryId || step.step_id !== domainOf(entityId)) {
        throw new Error("HA answered for another helper");
      }
      return storedValuesOf(readFlowForm(step));
    } finally {
      await this.close(flowId);
    }
  }

  /** What was read counts even when HA does not close the dialog. */
  private async close(flowId: string): Promise<void> {
    try {
      await this.templates.closeOptions(flowId);
    } catch (error) {
      this.logger.warn(`Dialog of a template helper not closed: ${logError(error)}`);
    }
  }

  /** A helper that was changed or deleted is not kept any longer. */
  private keepOnly(keys: ReadonlySet<string>): void {
    for (const key of [...this.kept.keys()]) if (!keys.has(key)) this.kept.delete(key);
  }
}

const domainOf = (entityId: string): string => entityId.split(".")[0] ?? "";
const keyOf = ({ entryId, modifiedAt }: TemplateHelper): string => `${entryId}:${modifiedAt}`;

/** The template helpers made through HA's dialog, by the same check as the list and the settings. */
function helpersIn({
  registry,
  entries,
}: {
  registry: readonly HaEntityRegistryEntry[];
  entries: readonly ConfigEntryOf[];
}): TemplateHelper[] {
  const byId = new Map(entries.map((entry) => [entry.entryId, entry]));
  const entryIds = new Set(byId.keys());

  return registry.flatMap((registryEntry): TemplateHelper[] => {
    const entryId = ownEntryIdOf({
      registryEntry,
      platform: TEMPLATE_INTEGRATION,
      entryIds,
      isKind: isTemplateKind,
    });
    if (entryId === null) return [];
    const modifiedAt = byId.get(entryId)?.modifiedAt;
    return [{ entityId: registryEntry.entity_id, entryId, modifiedAt }];
  });
}

/** Every value HA has stored in the form, sections too; whatever the kind calls its fields. */
function storedValuesOf(form: FlowForm): unknown[] {
  const read = (fields: FlowFormField[]): unknown[] =>
    fields.flatMap((field) => (field.fields ? read(field.fields) : [currentOf(field)]));

  return read(form.fields).filter((value) => value !== undefined && value !== null);
}

/** Resolves when `reading` is done, at the latest when the budget is used up. */
async function withinBudget(reading: Promise<void>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const budget = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, READ_BUDGET_MS);
  });
  try {
    await Promise.race([reading, budget]);
  } finally {
    clearTimeout(timer);
  }
}
