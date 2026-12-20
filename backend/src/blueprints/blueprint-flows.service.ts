import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { blueprintNeedsNewerHa, blueprintRefused } from "./blueprint-errors";
import { MESSAGE_ID } from "src/messages/message-ids";
import {
  BLUEPRINT_DOMAIN,
  FIELD_KIND,
  type BlueprintDomain,
} from "../core/blueprints/import/blueprintFormat";
import { FIELD_STATE, buildForm, type ValueProblem } from "../core/blueprints/form/formModel";
import { formInputsOf } from "../core/blueprints/form/prefill";
import { needsNewerHa } from "../core/blueprints/import/haVersion";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import { withoutEmptyValues } from "../core/blueprints/import/selectors";
import type { Raw } from "../core/blueprints/import/tree";
import { requirePlaceDescriptions } from "../editor/descriptions";
import { EditorService } from "../editor/editor.service";
import { FlowsService } from "../editor/flows.service";
import { EntriesService } from "../entries/entries.service";
import { ENTRY_ACTION } from "../entries/entry.model";
import { HomeFactsService } from "../lookups/home-facts.service";
import type { VersionUser } from "../versions/versions.model";
import { cleanValues } from "./blueprint-values";
import { BLUEPRINT_REPOSITORY } from "./blueprints.constants";
import { BlueprintsService } from "./blueprints.service";
import type { BlueprintRepository } from "./repositories/blueprint.repository";

/** A value that does not fit; the flow is made or saved anyway (core `buildForm`, probe8). */
export type ValueWarning = { key: string; problems: ValueProblem[] };

export type CreateFromBlueprintOptions = {
  domain: BlueprintDomain;
  path: string;
  name: string;
  categoryPath?: string | null;
  /** "mdi:…"; null or missing: the default icon. */
  icon?: string | null;
  areaId?: string | null;
  labelIds?: string[];
  values: unknown;
  /** "Gleich einschalten"; false switches a new automation off right away. Scripts ignore it. */
  isOn?: boolean;
};

export type CreatedFromBlueprint = {
  entityId: string;
  warnings: ValueWarning[];
  /**
   * Icon, area and labels are set after HA made the flow; false when that failed. The flow is
   * there, its icon, area and labels can be set in the detail view.
   */
  isPlaced: boolean;
  /** "Gleich einschalten" was off, but HA did not switch the new automation off; it runs. */
  isLeftOn: boolean;
};

export type BlueprintValues = { domain: BlueprintDomain; path: string; values: Raw };

export type ChangeValuesOptions = { entityId: string; values: unknown; user?: VersionUser };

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
    @Inject(BLUEPRINT_REPOSITORY) private readonly repository: BlueprintRepository,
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
   *   newer Home Assistant than this one (Fund 27).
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
      .catch((error: unknown) => this.newerHaOr({ error, recipe: checked.recipe }));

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
   * (probe11/12).
   *
   * @throws like {@link create}, and `BLUEPRINT_NOT_USED` for a flow of its own.
   */
  async changeValues({ entityId, values, user }: ChangeValuesOptions): Promise<ValueWarning[]> {
    const use = await this.editor.getBlueprintUse(entityId);
    const checked = await this.checkValues({ domain: use.kind, path: use.path, values });
    requirePlaceDescriptions({ recipe: checked.recipe, values: checked.values, before: use.input });

    await this.editor.saveBlueprintInput({ entityId, input: checked.values, user });
    return checked.warnings;
  }

  /**
   * Values for a blueprint file as HomeAce takes them: a fresh plain copy, checked against the home.
   *
   * @throws like {@link create}.
   */
  async checkValues({
    domain,
    path,
    values,
  }: {
    domain: BlueprintDomain;
    path: string;
    values: unknown;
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

  /**
   * HA refused the new flow: when the blueprint names a newer Home Assistant than this one, that is
   * the reason, said with both versions (Fund 27); every other error stays as it is.
   */
  private async newerHaOr({ error, recipe }: { error: unknown; recipe: Recipe }): Promise<never> {
    const { minVersion } = recipe;
    const haVersion = minVersion ? await this.repository.haVersion().catch(() => "") : "";
    if (needsNewerHa({ minVersion, haVersion })) {
      throw blueprintNeedsNewerHa({ minVersion, haVersion });
    }
    throw error;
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
      this.logger.warn(`${entityId} stayed switched on: ${String(error)}`);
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
      this.logger.warn(`Icon, area or labels of ${entityId} not set: ${String(error)}`);
      return false;
    }
  }
}
