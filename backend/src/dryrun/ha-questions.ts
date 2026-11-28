import { QUESTION_KIND, type DryRunQuestion } from "../core/dryrun/dryrunFormat";
import { DRYRUN_HA_COMMAND } from "./dryrun.constants";

/** A repeat count wants a whole number, `for_each` a list (its length is the count). */
export type RenderExpects = "count" | "list";

/** What to ask HA for one open question of the engine. */
export type HaAsk =
  | { command: typeof DRYRUN_HA_COMMAND.testCondition; condition: unknown }
  | { command: typeof DRYRUN_HA_COMMAND.renderTemplate; template: string; expects: RenderExpects };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The read-only question for HA, or null when HA cannot answer it: waits (whether something comes
 * lies in the future) and `while` / `until` loops (they depend on what the loop itself changes).
 */
export function haAskFor(question: DryRunQuestion): HaAsk | null {
  if (question.kind === QUESTION_KIND.condition) {
    return { command: DRYRUN_HA_COMMAND.testCondition, condition: question.raw };
  }
  if (question.kind !== QUESTION_KIND.repeat || !isRecord(question.raw)) return null;

  const { count, for_each: forEach } = question.raw;
  if (question.type === "count" && typeof count === "string") {
    return { command: DRYRUN_HA_COMMAND.renderTemplate, template: count, expects: "count" };
  }
  if (question.type === "for_each" && typeof forEach === "string") {
    return { command: DRYRUN_HA_COMMAND.renderTemplate, template: forEach, expects: "list" };
  }
  return null;
}

/** `test_condition` answers `{ result: true | false | null }`; null (switched off) is no answer. */
export function answerFromCondition(result: unknown): boolean | undefined {
  const value = isRecord(result) ? result.result : undefined;
  return typeof value === "boolean" ? value : undefined;
}

/** The first event of `render_template`: `{ result }`, or `{ error }` when it failed. */
export function answerFromRender(event: unknown, expects: RenderExpects): number | undefined {
  if (!isRecord(event) || !("result" in event)) return undefined;

  const value = event.result;
  if (expects === "list") return Array.isArray(value) ? value.length : undefined;

  const count = typeof value === "number" ? value : Number(value);
  return Number.isInteger(count) && count >= 0 ? count : undefined;
}

/** Whether a value holds a template anywhere (HA renders those; the engine never does). */
export function holdsTemplate(value: unknown): boolean {
  const text = JSON.stringify(value) ?? "";
  return text.includes("{{") || text.includes("{%");
}
