import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { changedInHa, isBehindHa, refuseIfChangedInHa } from "src/common/api/save-guard";
import { blueprintRefused } from "./blueprint-errors";
import { logError } from "src/common/utils/log-text";
import { MESSAGE_ID } from "src/messages/message-ids";
import {
  BLUEPRINT_DOMAIN,
  FIELD_KIND,
  type BlueprintDomain,
} from "../core/blueprints/import/blueprintFormat";
import { FIELD_STATE, buildForm } from "../core/blueprints/form/formModel";
import { formInputsOf } from "../core/blueprints/form/prefill";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import { withoutEmptyValues } from "../core/blueprints/import/selectors";
import type { Raw } from "../core/blueprints/import/tree";
import { requirePlaceDescriptions } from "../editor/descriptions";
import { EditorService } from "../editor/editor.service";
import { FlowsService } from "../editor/flows.service";
import { EntriesService } from "../entries/entries.service";
import { ENTRY_ACTION } from "../entries/entry.model";
import { HomeFactsService } from "../lookups/home-facts.service";
import type {
  BlueprintValues,
  ChangeValuesOptions,
  CreatedFromBlueprint,
  CreateFromBlueprintOptions,
  SavedValues,
  ValueWarning,
} from "./blueprint-flows.model";
import { cleanValues } from "./blueprint-values";
import { BlueprintsService } from "./blueprints.service";
import { FlowCheckService } from "./flow-check.service";
import { OwnLocksService } from "./own/own-locks.service";
import { silentRefusalError, silentRefusalOf } from "./silent-refusals";
import { ownKeysOf } from "./trigger-variables";

/**
 * Automations and scripts made from a blueprint (A3 "Ausfüllen", A4 "Werte ändern"). They stay plain
 * HA blueprint automations (`use_blueprint`) and run without HomeAce.
 */
@Injectable()
export class BlueprintFlowsService {
  private readonly logger = new Logger(BlueprintFlowsService.name);

  constructor(
    private readonly blueprints: BlueprintsService,
    private readonly homeFacts: HomeFactsService,
    private readonly flows: FlowsService,
    private readonly editor: EditorService,
    private readonly entries: EntriesService,
    private readonly checks: FlowCheckService,
    private readonly locks: OwnLocksService,
  ) {}

  /**
   * Makes an automation or script from an installed blueprint, with name, icon, folder, area and
   * labels. HA makes every new automation switched on; with `isOn: false` it is switched off in the
   * same request, like a duplicate (DuplicateService), so it does not hang on the browser.
   * HA itself takes almost any value (probe8), so HomeAce checks: a missing value refuses, a value
   * that does not fit only warns.
   *
   * @throws BadRequestException `BLUEPRINT_VALUES_INVALID`; UnprocessableEntityException
   *   `BLUEPRINT_VALUES_MISSING` (one problem `missing` per input), `BLUEPRINT_REFUSED` when HomeAce cannot read the
   *   blueprint; NotFoundException `BLUEPRINT_NOT_FOUND`; `FLOW_INVALID` when HA refuses;
   *   UnprocessableEntityException `BLUEPRINT_NEEDS_NEWER_HA` when HA refuses and the blueprint names a
   *   newer Home Assistant than this one (Fund 27), `BLUEPRINT_VERSION_UNFINISHED` when a step of the
   *   blueprint is not filled in (0.17.2, Fund 74), `BLUEPRINT_VALUE_FIXED_ONLY` for a helper where a
   *   trigger reads the value (0.17.2, Fund 77), `BLUEPRINT_RUN_MAX_INVALID`,
   *   `BLUEPRINT_RUN_MODE_INVALID` and the like for a `max`, `mode` or another key beside the steps
   *   HA does not take (0.17.3, Fund 79 and 93).
   */
  async create(options: CreateFromBlueprintOptions): Promise<CreatedFromBlueprint> {
    const { domain, path } = options;
    const checked = await this.checkValues({ domain, path, values: options.values });
    const { values, warnings } = checked;
    requirePlaceDescriptions({ recipe: checked.recipe, values });

    const { entityId } = await this.flows
      .create({
        dto: { kind: domain, name: options.name, categoryPath: options.categoryPath },
        copyOf: { use_blueprint: { path, input: values } },
      })
      .catch(async (error: unknown) => {
        const flow = { domain, recipe: checked.recipe, values };
        throw await this.checks.explain({ error, ...flow, path });
      });

    const icon = options.icon?.trim() ?? "";
    const isPlaced = await this.place({
      entityId,
      icon: icon === "" ? null : icon,
      areaId: options.areaId ?? null,
      labelIds: options.labelIds ?? [],
    });

    const isLeftOn = await this.switchOff({
      entityId,
      isWanted: domain === BLUEPRINT_DOMAIN.automation && options.isOn === false,
    });

    return { entityId, warnings, isPlaced, isLeftOn };
  }

  /** Which of these automations and scripts are in a run right now. */
  running(entityIds: readonly string[]): Promise<string[]> {
    return this.editor.runningOf(entityIds);
  }

  /** The blueprint and the stored values of a flow made from one, for A4. */
  async values(entityId: string): Promise<BlueprintValues> {
    const use = await this.editor.getBlueprintUse(entityId);
    return { domain: use.kind, path: use.path, values: use.input };
  }

  /**
   * Replaces all values of a flow made from a blueprint (A4). Saving ends a run in progress
   * (probe11/12). One write at a time with the own blueprint it runs on: a version saved in another
   * tab meanwhile moved it with the values read before (0.17.3, Fund 81); waiting, this save reads
   * what that left, and answers the file it wrote onto with its version.
   *
   * @throws like {@link create}, and `BLUEPRINT_NOT_USED` for a flow of its own; ConflictException
   *   `FLOW_CHANGED_IN_HA` when HA's values are no longer `base` (key order aside), nothing written.
   */
  async changeValues({ entityId, values, base, user }: ChangeValuesOptions): Promise<SavedValues> {
    return this.locks.forFlow(entityId, async () => {
      const use = await this.editor.getBlueprintUse(entityId);
      // Someone else saved values since the page loaded them (HA, another tab): never overwrite that
      // unseen; the same guard as flows, scenes and helpers (0.17.3, Fund 65). HA stores the values
      // as checked, so they are checked first: HA holding exactly those is no change by others.
      // Only a refusal of the values becomes that answer, never HA being away or too slow
      const { kind: domain, path, stored } = use;
      const isBehind = isBehindHa({ base, current: use.input });
      const checked = await this.checkValues({ domain, path, values, stored }).catch(
        (error: unknown) => {
          throw isBehind && error instanceof HttpException ? changedInHa(entityId) : error;
        },
      );
      refuseIfChangedInHa({ entityId, base, current: use.input, sent: checked.values });
      requirePlaceDescriptions({
        recipe: checked.recipe,
        values: checked.values,
        before: use.input,
      });

      await this.editor
        .saveBlueprintInput({ entityId, input: checked.values, user })
        .catch(async (error: unknown) => {
          const flow = { domain: use.kind, recipe: checked.recipe, values: checked.values };
          throw await this.checks.explain({ error, ...flow, stored: use.stored, path });
        });
      const version = await this.locks.versionOf({ domain, path });
      return { warnings: checked.warnings, path, version };
    });
  }

  /**
   * Values for a blueprint file as HomeAce takes them: a fresh plain copy, checked against the home.
   * `stored`: the flow they go into, when it keeps its own keys beside `use_blueprint` (they win in
   * HA, probe9; 0.17.3, Fund 87); a new flow or one switched over has none.
   *
   * @throws like {@link create}.
   */
  async checkValues({
    domain,
    path,
    values,
    stored,
  }: {
    domain: BlueprintDomain;
    path: string;
    values: unknown;
    stored?: Raw;
  }): Promise<{ values: Raw; warnings: ValueWarning[]; recipe: Recipe }> {
    const recipe = await this.recipeOf({ domain, path });
    const slots = recipe.ingredients.filter((item) => item.field === FIELD_KIND.slot);
    const clean = cleanValues({
      values,
      keys: recipe.ingredients.map((item) => item.key),
      slotKeys: slots.map((item) => item.key),
      conditionKeys: slots
        .filter((item) => item.selector.kind === "condition")
        .map((item) => item.key),
    });

    if (!clean.isOk) {
      throw new BadRequestException(
        apiError({
          message: MESSAGE_ID.blueprintValuesInvalid,
          details: {
            params: { input: clean.input ?? "" },
            problems: [{ code: clean.problem, path: clean.input ?? "" }],
          },
        }),
      );
    }

    const home = await this.homeFacts.facts();
    const inputs = formInputsOf(recipe.ingredients);
    const given = withoutEmptyValues({ values: clean.values, inputs });
    const form = buildForm({ inputs, sections: recipe.sections, values: given, home });

    if (!form.canCreate) {
      throw new UnprocessableEntityException(
        apiError({
          message: MESSAGE_ID.blueprintValuesMissing,
          details: {
            problems: form.missing.map((key) => ({ code: FIELD_STATE.missing, path: key })),
          },
        }),
      );
    }

    // What HA saves and then does not run: a helper a trigger reads, `mode` or `max` (Fund 77, 79)
    const silent = silentRefusalOf(recipe, given, stored ? ownKeysOf(stored) : {});
    if (silent) throw silentRefusalError(silent);

    const warnings = form.fields
      .filter((field) => field.state === FIELD_STATE.wrong)
      .map((field) => ({ key: field.key, problems: field.problems }));

    return { values: given, warnings, recipe };
  }

  /** The recipe of an installed blueprint file, checked. */
  async recipeOf({ domain, path }: { domain: BlueprintDomain; path: string }): Promise<Recipe> {
    const { checked } = await this.blueprints.read({ domain, path });

    if (!checked.isOk) {
      throw blueprintRefused(checked.problems);
    }

    return checked.recipe;
  }

  /** Switches a new automation off; true when HA refused, so it is still on (the flow stays). */
  private async switchOff({
    entityId,
    isWanted,
  }: {
    entityId: string;
    isWanted: boolean;
  }): Promise<boolean> {
    if (!isWanted) return false;

    try {
      await this.entries.runAction({ entityId, action: ENTRY_ACTION.turnOff });
      return false;
    } catch (error) {
      this.logger.warn(`${entityId} stayed switched on: ${logError(error)}`);
      return true;
    }
  }

  /** Icon, area and labels of a new flow; false when HA refused them (the flow stays). */
  private async place({
    entityId,
    icon,
    areaId,
    labelIds,
  }: {
    entityId: string;
    icon: string | null;
    areaId: string | null;
    labelIds: string[];
  }): Promise<boolean> {
    if (icon === null && areaId === null && labelIds.length === 0) return true;

    try {
      await this.entries.update({
        entityId,
        changes: {
          ...(icon !== null ? { icon } : {}),
          ...(areaId !== null && areaId !== "" ? { areaId } : {}),
          ...(labelIds.length > 0 ? { labelIds } : {}),
        },
      });
      return true;
    } catch (error) {
      this.logger.warn(`Icon, area or labels of ${entityId} not set: ${logError(error)}`);
      return false;
    }
  }
}
