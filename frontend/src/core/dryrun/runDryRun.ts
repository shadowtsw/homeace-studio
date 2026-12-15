// Copied from core/dryrun/runDryRun.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { END, runActions, type End } from "./actions";
import { checkAll, VERDICT } from "./conditions";
import {
  MAX_ASK_ROUNDS,
  OUTCOME,
  REASON,
  SECTION,
  STEP_STATUS,
  WEEKDAYS,
  type DryRunAnswer,
  type DryRunClock,
  type DryRunInput,
  type DryRunQuestion,
  type DryRunResult,
  type DryRunTrigger,
  type Outcome,
  type ReasonCode,
} from "./dryrunFormat";
import { markList, reason, record, type Run } from "./trace";
import { asList, asText, hasOwn, isEntityId, isRecord, join, keyIn, type Raw } from "./values";

/**
 * Works out what one run of an automation or script would do: which trigger starts it, which
 * conditions pass, which branches are taken and which actions would be called. Nothing is called
 * and nothing is sent anywhere; the input is read only.
 *
 * Where the engine cannot work something out (templates, sun, devices, waits), it asks: the
 * question comes back in `questions` and the run goes on with the likely answer. Answers given in
 * `input.answers` decide those places in the next run.
 */
export function runDryRun(input: DryRunInput): DryRunResult {
  const config = input.config;
  if (!isRecord(config)) return finish(newRun(input, null), OUTCOME.invalid);
  if ("use_blueprint" in config) return finish(newRun(input, null), OUTCOME.blueprint);

  if (isScript(config)) {
    const run = newRun(input, null);
    return finish(run, outcomeOf(runActions(run, config.sequence, "sequence")));
  }

  const triggerKey = keyIn(config, ["triggers", "trigger"]);
  const conditionKey = keyIn(config, ["conditions", "condition"]);
  const actionKey = keyIn(config, ["actions", "action"]);
  const triggers = asList(config[triggerKey]);
  const trigger = cleanTrigger(input.trigger);
  const firedIndex = trigger.kind === "trigger" ? trigger.index : null;

  if (firedIndex !== null) {
    const candidate = Number.isInteger(firedIndex) ? triggers[firedIndex] : undefined;
    if (!isRecord(candidate)) return finish(newRun(input, null), OUTCOME.triggerMissing);
    if (candidate.enabled === false) return finish(newRun(input, null), OUTCOME.triggerDisabled);
  }

  const fired = firedIndex === null ? null : (triggers[firedIndex] as Raw);
  // HA gives a trigger without an id its place in the list as id.
  const run = newRun(input, fired ? (asText(fired.id) ?? String(firedIndex)) : null);
  noteTriggers(run, { triggers, path: triggerKey, firedIndex });

  const skipsConditions = trigger.kind === "manual" && !trigger.withConditions;
  if (skipsConditions) {
    markList(run, {
      section: SECTION.condition,
      value: config[conditionKey],
      path: conditionKey,
      status: STEP_STATUS.skipped,
      reasonCode: REASON.manualRun,
    });
  } else {
    // HA checks every condition of the automation; an error does not stop the others.
    const verdict = checkAll(run, {
      value: config[conditionKey],
      path: conditionKey,
      stopsAtError: false,
    });
    if (verdict === VERDICT.fail || verdict === VERDICT.error) {
      markList(run, {
        section: SECTION.action,
        value: config[actionKey],
        path: actionKey,
        status: STEP_STATUS.notReached,
      });
      return finish(run, run.isLimitReached ? OUTCOME.limit : OUTCOME.conditionsFailed);
    }
  }

  return finish(run, outcomeOf(runActions(run, config[actionKey], actionKey)));
}

/** Which trigger starts the run; anything unreadable counts as a manual run. */
export function cleanTrigger(trigger: unknown): DryRunTrigger {
  const raw: Raw = isRecord(trigger) ? trigger : {};
  if (raw.kind === "trigger" && typeof raw.index === "number") {
    return isEntityId(raw.entityId)
      ? { kind: "trigger", index: raw.index, entityId: raw.entityId }
      : { kind: "trigger", index: raw.index };
  }
  return { kind: "manual", withConditions: raw.withConditions === true };
}

/** A script config has `sequence` and none of the automation keys. */
function isScript(config: Raw): boolean {
  const automationKeys = ["triggers", "trigger", "actions", "action"];
  return "sequence" in config && !automationKeys.some((key) => key in config);
}

type NoteTriggersOptions = { triggers: unknown[]; path: string; firedIndex: number | null };

function noteTriggers(run: Run, { triggers, path, firedIndex }: NoteTriggersOptions): void {
  triggers.forEach((trigger, index) => {
    const isOff = isRecord(trigger) && trigger.enabled === false;
    let code: ReasonCode = REASON.notFired;
    if (index === firedIndex) code = REASON.fired;
    else if (isOff) code = REASON.disabled;
    else if (firedIndex === null) code = REASON.manualRun;
    record(run, {
      path: join(path, index),
      section: SECTION.trigger,
      status: index === firedIndex ? STEP_STATUS.ran : STEP_STATUS.skipped,
      reason: reason(code),
    });
  });
}

const END_OUTCOME: Record<End, Outcome> = {
  [END.conditionFailed]: OUTCOME.stoppedByCondition,
  [END.stopped]: OUTCOME.stopped,
  [END.stoppedWithError]: OUTCOME.stoppedWithError,
  [END.timedOut]: OUTCOME.timedOut,
  [END.waitsForever]: OUTCOME.waitsForever,
  [END.limit]: OUTCOME.limit,
};

function outcomeOf(end: End | null): Outcome {
  return end ? END_OUTCOME[end] : OUTCOME.done;
}

/** A fresh run; states, answers and the clock come from outside and are checked first. */
function newRun(input: DryRunInput, triggerId: string | null): Run {
  return {
    states: isRecord(input.states) ? input.states : {},
    clock: cleanClock(input.clock),
    answers: isRecord(input.answers) ? input.answers : {},
    triggerId,
    blocks: new Map(),
    calls: [],
    questions: new Map(),
    steps: 0,
    depth: 0,
    isLimitReached: false,
  };
}

const DAY_SECONDS = 24 * 3600;

function cleanClock(clock: DryRunClock | undefined): DryRunClock | null {
  if (!isRecord(clock)) return null;

  const { epochMs, weekday, secondsOfDay } = clock;
  const isValid =
    Number.isFinite(epochMs) &&
    (WEEKDAYS as readonly string[]).includes(weekday) &&
    Number.isFinite(secondsOfDay) &&
    secondsOfDay >= 0 &&
    secondsOfDay < DAY_SECONDS;
  return isValid ? { epochMs, weekday, secondsOfDay } : null;
}

function finish(run: Run, outcome: Outcome): DryRunResult {
  return {
    outcome: run.isLimitReached ? OUTCOME.limit : outcome,
    blocks: Object.fromEntries(run.blocks),
    calls: run.calls,
    questions: [...run.questions.values()],
  };
}

/**
 * Answers the engine's open questions from somewhere else (Paket 2: HA's own condition test, read
 * only) and runs again with them, a few rounds at most, since new branches can ask new questions.
 * Answers in `input.answers` (the "Regler") always win and are never asked.
 */
export type DryRunOracle = (questions: DryRunQuestion[]) => Promise<Record<string, DryRunAnswer>>;

export async function runDryRunAsking(
  input: DryRunInput,
  oracle: DryRunOracle,
): Promise<DryRunResult> {
  const given = isRecord(input.answers) ? input.answers : {};
  const found = new Map<string, DryRunAnswer>();
  const asked = new Set<string>();
  let result = runDryRun(input);

  for (let round = 0; round < MAX_ASK_ROUNDS; round += 1) {
    const open = result.questions.filter(
      (question) => question.answer === undefined && !asked.has(question.id),
    );
    if (!open.length) break;

    open.forEach((question) => asked.add(question.id));
    const answers = await oracle(open);
    const sizeBefore = found.size;
    for (const question of open) {
      const answer =
        isRecord(answers) && hasOwn(answers, question.id) ? answers[question.id] : undefined;
      if (answer !== undefined) found.set(question.id, answer);
    }
    if (found.size === sizeBefore) break;

    result = runDryRun({ ...input, answers: { ...Object.fromEntries(found), ...given } });
  }
  return result;
}
