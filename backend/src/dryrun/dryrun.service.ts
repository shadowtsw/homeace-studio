import { Injectable } from "@nestjs/common";

import type {
  DryRunAnswer,
  DryRunInput,
  DryRunQuestion,
  DryRunResult,
} from "../core/dryrun/dryrunFormat";
import { runDryRunAsking } from "../core/dryrun/runDryRun";
import { triggerVariables } from "../core/dryrun/triggerVariables";
import { HaConnectionService } from "../ha/ha-connection.service";
import {
  DRYRUN_HA_COMMAND,
  MAX_HA_QUESTIONS,
  MAX_VARIABLES,
  RENDER_TIMEOUT_S,
  VARIABLE_NAME,
} from "./dryrun.constants";
import { answerFromCondition, answerFromRender, haAskFor, holdsTemplate } from "./ha-questions";

type Variables = Record<string, unknown>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The dry run with HA's help (Probelauf Paket 2): the engine in core/dryrun works out what it can,
 * HA answers, read only, what it cannot (templates, sun, zones, devices, `for` with the real time of
 * the last change). Only `test_condition` and `render_template` are ever sent; nothing runs, nothing
 * is stored. No endpoint uses it yet: the trace counter-check of Paket 3 does, in test builds only.
 *
 * Known limit: HA always checks with the real states, so its answer is right for "now"; an answer
 * given in the input (a "Regler") is never overruled.
 */
@Injectable()
export class DryRunService {
  constructor(private readonly ha: HaConnectionService) {}

  async run(input: DryRunInput): Promise<DryRunResult> {
    const variables = await this.variablesFor(input);
    return runDryRunAsking(input, (questions) => this.answer(questions, variables));
  }

  /** HA's answers by question id; a question HA cannot answer, or answers with an error, stays open. */
  async answer(
    questions: DryRunQuestion[],
    variables: Variables,
  ): Promise<Record<string, DryRunAnswer>> {
    const answers: Record<string, DryRunAnswer> = {};

    // One after the other, so a large automation never floods HA.
    for (const question of questions.slice(0, MAX_HA_QUESTIONS)) {
      const answer = await this.askHa(question, variables);
      if (answer !== undefined) answers[question.id] = answer;
    }
    return answers;
  }

  /**
   * What the run's templates can read: `trigger` as HA builds it, then the automation's own
   * `variables` in their order (templates rendered by HA, plain values as they are). Variables set
   * inside the actions are not known; templates that need them stay unanswered.
   */
  async variablesFor(input: DryRunInput): Promise<Variables> {
    const variables: Variables = { ...triggerVariables(input) };
    const config = isRecord(input.config) ? input.config : {};
    const declared = isRecord(config.variables) ? Object.entries(config.variables) : [];

    for (const [name, value] of declared.slice(0, MAX_VARIABLES)) {
      if (!VARIABLE_NAME.test(name)) continue;
      if (!holdsTemplate(value)) {
        variables[name] = value;
        continue;
      }
      if (typeof value !== "string") continue;

      const event = await this.render(value, variables).catch(() => null);
      if (isRecord(event) && "result" in event) variables[name] = event.result;
    }
    return variables;
  }

  private async askHa(
    question: DryRunQuestion,
    variables: Variables,
  ): Promise<DryRunAnswer | undefined> {
    const ask = haAskFor(question);
    if (!ask) return undefined;

    try {
      if (ask.command === DRYRUN_HA_COMMAND.testCondition) {
        const result = await this.ha.call<unknown>({
          type: DRYRUN_HA_COMMAND.testCondition,
          payload: { condition: ask.condition, variables },
        });
        return answerFromCondition(result);
      }
      return answerFromRender(await this.render(ask.template, variables), ask.expects);
    } catch {
      // HA's error (unknown entity, undefined variable): the engine's own result stands.
      return undefined;
    }
  }

  private render(template: string, variables: Variables): Promise<unknown> {
    return this.ha.snapshot<unknown>({
      type: DRYRUN_HA_COMMAND.renderTemplate,
      payload: {
        template,
        variables,
        strict: true,
        report_errors: true,
        timeout: RENDER_TIMEOUT_S,
      },
    });
  }
}
