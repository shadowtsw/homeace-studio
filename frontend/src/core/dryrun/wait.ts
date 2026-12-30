// Copied from core/dryrun/wait.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { WAIT_BRANCH, type WaitBranch } from "../flow/waitBranches";
import {
  QUESTION_KIND,
  REASON,
  SECTION,
  STEP_STATUS,
  WAIT_ANSWER,
  type StepStatus,
} from "./dryrunFormat";
import { ask, markList, reason, record, type Run } from "./trace";
import { join, param, toSeconds, type Raw } from "./values";

/** How a wait went: which of its lists runs now (HA 2027.1), or why the run ends there. */
export type WaitEnd =
  { branch: WaitBranch; end: null } | { branch: null; end: "waitsForever" | "timedOut" };

/**
 * wait_for_trigger / wait_template: whether it comes is asked; meanwhile it is taken as coming. A
 * wait without a timeout that does not come never ends; with `continue_on_timeout: false` the run
 * ends when the time runs out.
 */
export function checkWait(run: Run, raw: Raw, path: string): WaitEnd {
  const type = "wait_for_trigger" in raw ? "wait_for_trigger" : "wait_template";
  const triggersPath = join(path, "wait_for_trigger");
  const markTriggers = (status: StepStatus) =>
    markList(run, {
      section: SECTION.trigger,
      value: raw.wait_for_trigger,
      path: triggersPath,
      status,
    });
  const answer = ask(run, {
    id: path,
    kind: QUESTION_KIND.wait,
    section: SECTION.action,
    type,
    assumed: WAIT_ANSWER.comes,
    raw,
  });

  if (answer === undefined || answer === WAIT_ANSWER.comes) {
    const status = answer === undefined ? STEP_STATUS.open : STEP_STATUS.ran;
    record(run, {
      path,
      section: SECTION.action,
      status,
      ...(answer ? { isAnswered: true } : {}),
      reason: reason(REASON.waitComes),
    });
    markTriggers(answer === undefined ? STEP_STATUS.open : STEP_STATUS.assumed);
    return { branch: WAIT_BRANCH.complete, end: null };
  }

  markTriggers(STEP_STATUS.notReached);
  if (raw.timeout === undefined) {
    record(run, {
      path,
      section: SECTION.action,
      status: STEP_STATUS.ran,
      isAnswered: true,
      reason: reason(REASON.waitsForever),
    });
    return { branch: null, end: "waitsForever" };
  }

  const seconds = toSeconds(raw.timeout);
  record(run, {
    path,
    section: SECTION.action,
    status: STEP_STATUS.ran,
    isAnswered: true,
    reason: reason(
      REASON.waitTimeout,
      seconds === null ? { text: param(raw.timeout) } : { seconds },
    ),
  });
  return raw.continue_on_timeout === false
    ? { branch: null, end: "timedOut" }
    : { branch: WAIT_BRANCH.timeout, end: null };
}
