import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { logError } from "src/common/utils/log-text";
import { HaCommandError } from "src/ha/ha-command.error";
import { MESSAGE_ID } from "src/messages/message-ids";
import { BLUEPRINT_DOMAIN, type BlueprintDomain } from "../core/blueprints/import/blueprintFormat";
import { isOwnPath } from "./blueprint-paths";
import { needsNewerHa } from "../core/blueprints/import/haVersion";
import { own, plainText, type Raw } from "../core/blueprints/import/tree";
import { fillRecipe, type Recipe } from "../core/blueprints/recipe/recipe";
import { unfinishedSteps } from "../core/blueprints/recipe/unfinished";
import {
  blueprintNeedsNewerHa,
  blueprintVersionUnfinished,
  flowInvalidReason,
} from "./blueprint-errors";
import {
  BLUEPRINT_REPOSITORY,
  FLOW_CHECK_MAX_BYTES,
  HA_REASON_MAX_LENGTH,
} from "./blueprints.constants";
import type { BlueprintRepository, ValidateOptions } from "./repositories/blueprint.repository";
import { silentReason, silentRefusalIn } from "./silent-refusals";
import { judgeNames, nameQuestions, type NameCheck } from "./trigger-names";
import { ownKeysOf } from "./trigger-variables";

/** A flow made from a blueprint: the recipe, its values and the flow's own keys on top. */
export type FilledFlow = {
  domain: BlueprintDomain;
  recipe: Recipe;
  values: Raw;
  /** The stored flow: its own keys replace those of the blueprint, like in HA. */
  stored?: Raw;
};

/**
 * Asks Home Assistant whether it would load a flow (`validate_config`), before anything is written
 * (0.17.2, Fund 74). It answers exactly like saving the flow and like loading it through its
 * blueprint (measured on 2026.12.3 and 2025.8.0, scripts/ha-check "Unfinished steps"), so nobody is
 * treated more strictly than by HA: unknown kinds of a forum blueprint are HA's to judge.
 * HA does not check what stands beside the steps nor what a trigger variable gets; `mode`, `max`
 * (0.17.3, Fund 79), `max_exceeded`, `trace`, `initial_state`, a script's `icon` and `fields`
 * (Fund 93) and the trigger variables are found by `silentRefusalIn`.
 */
@Injectable()
export class FlowCheckService {
  private readonly logger = new Logger(FlowCheckService.name);

  constructor(@Inject(BLUEPRINT_REPOSITORY) private readonly repository: BlueprintRepository) {}

  /**
   * HA's reason it would not load this flow; null when it would.
   *
   * @throws ServiceUnavailableException `BLUEPRINT_NOT_CHECKED` when HA does not answer.
   */
  async refusalOf({ domain, recipe, values, stored = {} }: FilledFlow): Promise<string | null> {
    const { config, missing } = fillRecipe({ recipe, values, own: ownKeysOf(stored) });
    if (!config) return `Missing input ${missing.join(", ")}`;

    const lists = listsOf(domain, config);
    for (const [name, steps] of Object.entries(lists)) {
      if (steps === undefined) return `${name}: required key not provided`;
    }
    const answer = await this.ask(withVariables(lists, config));
    const refused = Object.entries(answer).find(([, { valid }]) => !valid);
    if (!refused) {
      const silent = silentRefusalIn(recipe, config, ownKeysOf(stored));
      return silent && silentReason(silent);
    }

    const [list, { error }] = refused;
    const name = domain === BLUEPRINT_DOMAIN.script ? "sequence" : list;
    return plainText({ text: `${name}: ${error ?? ""}`, maxLength: HA_REASON_MAX_LENGTH });
  }

  /**
   * Names a trigger's formula reads that HA does not know when it triggers (0.17.3, Fund 86 and
   * 101): HA says which names it knows, the formula's text whether one fails there every time
   * (`judgeNames`). Nothing of it depends on the home's state now. No answer blocks nothing.
   */
  async nameCheck(recipe: Recipe): Promise<NameCheck> {
    const asked = nameQuestions(recipe).map(async (question) => {
      const { candidates: names, variables } = question;
      const unknown = await this.repository.unknownNames({ names, variables }).catch(() => []);
      return judgeNames(question, unknown);
    });
    const answers = await Promise.all(asked);
    return {
      unknownName: answers.find((answer) => answer.unknownName)?.unknownName ?? null,
      nameHints: answers.flatMap((answer) => answer.nameHints),
    };
  }

  /**
   * Why HA refused to save a flow made from a blueprint, said so that it helps: HA only answers
   * "required key not provided at 'use_blueprint'", whatever is wrong. A blueprint that names a newer
   * Home Assistant comes first (Fund 27), then a step of the blueprint that is not filled in, then
   * HA's own reason for the filled-in flow. Every other error stays as it is. `path`: the
   * blueprint's, when it may not be one of HomeAce (one from outside cannot be filled in here).
   */
  async explain({
    error,
    path,
    ...flow
  }: FilledFlow & { error: unknown; path?: string }): Promise<unknown> {
    const { minVersion } = flow.recipe;
    const haVersion = minVersion ? await this.repository.haVersion().catch(() => "") : "";
    if (needsNewerHa({ minVersion, haVersion })) {
      return blueprintNeedsNewerHa({ minVersion, haVersion });
    }
    if (flowInvalidReason(error) === null) return error;

    const [unfinished] = unfinishedSteps(flow.recipe);
    if (unfinished) {
      const isOwn = path === undefined || isOwnPath(path);
      return blueprintVersionUnfinished({ name: flow.recipe.name, step: unfinished, isOwn });
    }
    const reason = await this.refusalOf(flow).catch(() => null);
    if (reason === null) return error;
    return new BadRequestException(
      apiError({ message: MESSAGE_ID.flowInvalid, details: { params: { reason } } }),
    );
  }

  private async ask(lists: ValidateOptions) {
    try {
      const size = Buffer.byteLength(JSON.stringify(lists));
      // HA drops the whole connection over a message this big; no handwritten flow comes near it
      if (size > FLOW_CHECK_MAX_BYTES) throw new Error(`a flow of ${size} bytes`);
      return await this.repository.validate(lists);
    } catch (error) {
      // HA's check itself fell over the flow ("unknown_error"): loading it does as well
      if (error instanceof HaCommandError) {
        return { actions: { valid: false, error: error.message } };
      }
      this.logger.warn(`Home Assistant could not check a flow: ${logError(error)}`);
      throw new ServiceUnavailableException(apiError({ message: MESSAGE_ID.blueprintNotChecked }));
    }
  }
}

/** The lists HA checks, under the names it checks them by; `undefined` where HA needs one. */
function listsOf(domain: BlueprintDomain, config: Raw): ValidateOptions {
  if (domain === BLUEPRINT_DOMAIN.script) return { actions: listAt(config, "sequence") };

  const conditions = listAt(config, "conditions", "condition");
  return {
    triggers: listAt(config, "triggers", "trigger"),
    actions: listAt(config, "actions", "action"),
    ...(conditions === undefined ? {} : { conditions }),
  };
}

/** A list by its name or its older one; left empty (`actions:`) it is an empty list, as in HA. */
function listAt(config: Raw, ...names: string[]): unknown {
  const name = names.find((key) => own(config, key) !== undefined);
  return name && (own(config, name) ?? []);
}

/** The flow's variables checked as steps at the end: HA takes them apart by the same rules. */
function withVariables(lists: ValidateOptions, config: Raw): ValidateOptions {
  const variables = ["trigger_variables", "variables"]
    .map((key) => own(config, key))
    .filter((value) => value !== undefined)
    .map((value) => ({ variables: value }));
  if (variables.length === 0) return lists;

  const { actions } = lists;
  const steps: unknown[] = Array.isArray(actions) ? actions : [actions];
  return { ...lists, actions: [...steps, ...variables] };
}
