import { Injectable } from "@nestjs/common";

import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import { HaConnectionService } from "../../ha/ha-connection.service";
import { HaCommandError } from "../../ha/ha-command.error";
import { HA_COMMAND, HA_FLOW_ANSWER_MAX_BYTES } from "../../ha/ha.constants";
import { plainError, renderAnswerOf } from "../../templates/render-answer";
import { RENDER_TIMEOUT_S, TEMPLATES_HA_COMMAND } from "../../templates/templates.constants";
import type {
  BlueprintRef,
  BlueprintRepository,
  HaBlueprintEntry,
  ListVerdict,
  RenderOptions,
  SaveBlueprintOptions,
  SubstituteOptions,
  ValidateOptions,
} from "./blueprint.repository";

/** `search/related` names the users of a blueprint under its domain. */
type HaRelated = Partial<Record<BlueprintDomain, string[]>>;

/** `search/related` item types of blueprints: `automation_blueprint`, `script_blueprint`. */
const RELATED_SUFFIX = "_blueprint";

@Injectable()
export class HaBlueprintRepository implements BlueprintRepository {
  constructor(private readonly ha: HaConnectionService) {}

  list(domain: BlueprintDomain): Promise<Record<string, HaBlueprintEntry>> {
    return this.ha.call<Record<string, HaBlueprintEntry>>({
      type: HA_COMMAND.blueprintList,
      payload: { domain },
    });
  }

  async substitute({ domain, path, input }: SubstituteOptions): Promise<Record<string, unknown>> {
    const answer = await this.ha.call<{ substituted_config: Record<string, unknown> }>({
      type: HA_COMMAND.blueprintSubstitute,
      payload: { domain, path, input },
      maxAnswerBytes: HA_FLOW_ANSWER_MAX_BYTES,
    });
    return answer.substituted_config;
  }

  async save({
    domain,
    path,
    yaml,
    sourceUrl,
    allowOverride,
  }: SaveBlueprintOptions): Promise<void> {
    await this.ha.call({
      type: HA_COMMAND.blueprintSave,
      payload: {
        domain,
        path,
        yaml,
        ...(sourceUrl ? { source_url: sourceUrl } : {}),
        ...(allowOverride ? { allow_override: true } : {}),
      },
    });
  }

  async delete({ domain, path }: BlueprintRef): Promise<void> {
    await this.ha.call({ type: HA_COMMAND.blueprintDelete, payload: { domain, path } });
  }

  async users({ domain, path }: BlueprintRef): Promise<string[]> {
    const related = await this.ha.call<HaRelated>({
      type: HA_COMMAND.searchRelated,
      payload: { item_type: domain + RELATED_SUFFIX, item_id: path },
    });
    return related[domain] ?? [];
  }

  validate(options: ValidateOptions): Promise<Record<string, ListVerdict>> {
    return this.ha.call<Record<string, ListVerdict>>({
      type: HA_COMMAND.validateConfig,
      payload: options,
      maxAnswerBytes: HA_FLOW_ANSWER_MAX_BYTES,
    });
  }

  async renderError({ template, variables }: RenderOptions): Promise<string | null> {
    try {
      const event = await this.ha.snapshot<unknown>({
        type: TEMPLATES_HA_COMMAND.renderTemplate,
        payload: {
          template,
          variables,
          strict: true,
          report_errors: true,
          timeout: RENDER_TIMEOUT_S,
        },
      });
      const answer = renderAnswerOf(event);
      return "error" in answer ? answer.error : null;
    } catch (error) {
      // A formula HA cannot read is its answer; anything else is no answer
      if (error instanceof HaCommandError) return plainError(error.message);
      throw error;
    }
  }

  async haVersion(): Promise<string> {
    const config = await this.ha.call<{ version?: unknown }>({ type: HA_COMMAND.getConfig });
    return typeof config.version === "string" ? config.version : "";
  }
}
