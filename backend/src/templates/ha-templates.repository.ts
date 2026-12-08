import { Injectable } from "@nestjs/common";

import { HaCommandError } from "../ha/ha-command.error";
import { HaConnectionService } from "../ha/ha-connection.service";
import { plainError, renderAnswerOf } from "./render-answer";
import { RENDER_TIMEOUT_S, TEMPLATES_HA_COMMAND } from "./templates.constants";
import type { RenderAnswer, TemplatesRepository } from "./templates.repository";

/**
 * WS `render_template`, the command of HA's developer tools: HA's template engine is read only (it
 * can read states, never call a service), and HA stops a render after `timeout` seconds. HomeAce
 * takes the first answer and unsubscribes at once, so HA keeps nothing running.
 */
@Injectable()
export class HaTemplatesRepository implements TemplatesRepository {
  constructor(private readonly ha: HaConnectionService) {}

  async render(template: string): Promise<RenderAnswer> {
    try {
      const event = await this.ha.snapshot<unknown>({
        type: TEMPLATES_HA_COMMAND.renderTemplate,
        payload: {
          template,
          strict: true,
          report_errors: true,
          timeout: RENDER_TIMEOUT_S,
        },
      });
      return renderAnswerOf(event);
    } catch (error) {
      // A template HA cannot read or that runs too long is HA's answer, not a failure of the app.
      if (error instanceof HaCommandError) return { error: plainError(error.message) };
      throw error;
    }
  }
}
