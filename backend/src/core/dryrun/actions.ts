// Copied from core/dryrun/actions.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { checkAll, checkCondition, VERDICT } from "./conditions";
import {
  CALL_KIND,
  MAX_REPEAT_ANSWER,
  MAX_TRACED_ROUNDS,
  QUESTION_KIND,
  REASON,
  SECTION,
  STEP_STATUS,
  WAIT_ANSWER,
  type CallKind,
  type Reason,
  type ReasonCode,
  type Section,
  type StepStatus,
} from "./dryrunFormat";
import {
  ask,
  canStep,
  deeper,
  markBlock,
  markList,
  markRest,
  reason,
  record,
  type Run,
} from "./trace";
import {
  asList,
  asRecord,
  asText,
  entityIdsIn,
  isTemplate,
  join,
  param,
  toNumber,
  toSeconds,
  type Raw,
} from "./values";

/** Why a list of actions ended early. */
export const END = {
  /** A condition action failed: it ends its own sequence only, as in HA. */
  conditionFailed: "conditionFailed",
  stopped: "stopped",
  stoppedWithError: "stoppedWithError",
  timedOut: "timedOut",
  waitsForever: "waitsForever",
  limit: "limit",
} as const;
export type End = (typeof END)[keyof typeof END];

/**
 * Runs a list of actions in order. When one ends the run, the rest of the list is "not reached".
 *
 * @returns Why it ended early, or null when every action ran.
 */
export function runActions(run: Run, value: unknown, path: string): End | null {
  for (const [index, item] of asList(value).entries()) {
    const end = runAction(run, item, join(path, index));
    if (end) {
      markRest(run, {
        section: SECTION.action,
        value,
        path,
        status: STEP_STATUS.notReached,
        from: index + 1,
      });
      return end;
    }
  }
  return null;
}

/**
 * A sequence HA runs as its own script (then, else, an option, a round of a repeat, a branch of
 * parallel): a failed condition ends only this sequence; stop, errors and endless waits end the run.
 */
function runNested(run: Run, value: unknown, path: string): End | null {
  const end = runActions(run, value, path);
  return end === END.conditionFailed ? null : end;
}

function runAction(run: Run, item: unknown, path: string): End | null {
  if (!canStep(run)) {
    markBlock(run, {
      section: SECTION.action,
      value: item,
      path,
      status: STEP_STATUS.notReached,
      reasonCode: REASON.limitReached,
    });
    return END.limit;
  }
  return deeper(run, () => actionInside(run, asRecord(item), path));
}

function actionInside(run: Run, raw: Raw, path: string): End | null {
  if (raw.enabled === false) {
    markBlock(run, {
      section: "condition" in raw ? SECTION.condition : SECTION.action,
      value: raw,
      path,
      status: STEP_STATUS.skipped,
      reasonCode: REASON.disabled,
    });
    return null;
  }

  // The same order the flow view tells blocks apart in.
  const service = asText(raw.action) ?? asText(raw.service) ?? asText(raw.service_template);
  if (service !== undefined) {
    return noteCall(run, { path, kind: CALL_KIND.service, name: service, raw, data: dataOf(raw) });
  }
  if ("condition" in raw) {
    const verdict = checkCondition(run, raw, path);
    return verdict === VERDICT.pass || verdict === VERDICT.neutral ? null : END.conditionFailed;
  }
  // `undefined` means "none of these"; `null` means "ran, no end" and must not fall through.
  const end = branchAction(run, raw, path);
  return end === undefined ? simpleAction(run, raw, path) : end;
}

/** Actions with blocks inside; undefined when `raw` is none of them. */
function branchAction(run: Run, raw: Raw, path: string): End | null | undefined {
  if ("delay" in raw) {
    const seconds = toSeconds(raw.delay);
    const params: Reason["params"] = seconds === null ? { text: param(raw.delay) } : { seconds };
    noteRan(run, path, reason(REASON.delaySkipped, params));
    return null;
  }
  if ("if" in raw) return runIf(run, raw, path);
  if ("choose" in raw) return runChoose(run, raw, path);
  if ("repeat" in raw) return runRepeat(run, raw, path);
  if ("parallel" in raw) return runParallel(run, raw, path);
  if ("sequence" in raw) {
    noteRan(run, path);
    return runNested(run, raw.sequence, join(path, "sequence"));
  }
  if ("wait_for_trigger" in raw || "wait_template" in raw) return runWait(run, raw, path);
  return undefined;
}

/** Actions without blocks inside. */
function simpleAction(run: Run, raw: Raw, path: string): End | null {
  if ("variables" in raw) {
    noteRan(run, path, reason(REASON.variablesSet));
    return null;
  }
  if ("stop" in raw) {
    noteRan(run, path, reason(REASON.stopped, { text: param(raw.stop ?? "") }));
    return raw.error === true ? END.stoppedWithError : END.stopped;
  }
  if ("event" in raw) {
    return noteCall(run, {
      path,
      kind: CALL_KIND.event,
      name: String(raw.event),
      raw: {},
      data: raw.event_data,
    });
  }
  if ("scene" in raw) {
    return noteCall(run, {
      path,
      kind: CALL_KIND.scene,
      name: String(raw.scene),
      raw: { entity_id: raw.scene },
      data: undefined,
    });
  }
  if ("device_id" in raw && "domain" in raw) {
    return noteCall(run, {
      path,
      kind: CALL_KIND.device,
      name: String(raw.domain),
      raw,
      data: raw,
    });
  }
  if ("set_conversation_response" in raw) {
    noteRan(run, path);
    return null;
  }

  record(run, {
    path,
    section: SECTION.action,
    status: STEP_STATUS.unknown,
    reason: reason(REASON.unknownKind, { kind: param(Object.keys(raw)[0] ?? "") }),
  });
  return null;
}

function noteRan(run: Run, path: string, why?: Reason): void {
  record(run, {
    path,
    section: SECTION.action,
    status: STEP_STATUS.ran,
    ...(why ? { reason: why } : {}),
  });
}

type NoteCallOptions = { path: string; kind: CallKind; name: string; raw: Raw; data: unknown };

/** Notes what the action would do; nothing is ever called. */
function noteCall(run: Run, { path, kind, name, raw, data }: NoteCallOptions): null {
  const target = asRecord(raw.target);
  const entityIds = [
    ...new Set([
      ...entityIdsIn(target.entity_id),
      ...entityIdsIn(raw.entity_id),
      ...entityIdsIn(asRecord(data).entity_id),
    ]),
  ];
  run.calls.push({ path, kind, name: param(name), entityIds, data });
  noteRan(run, path, reason(REASON.called, { name: param(name) }));
  return null;
}

const dataOf = (raw: Raw): unknown => raw.data ?? raw.data_template;

function runIf(run: Run, raw: Raw, path: string): End | null {
  const verdict = checkAll(run, { value: raw.if, path: join(path, "if"), stopsAtError: true });
  const isThen = verdict === VERDICT.pass;
  const hasElse = raw.else !== undefined;
  let code: ReasonCode = REASON.noBranch;
  if (isThen) code = REASON.thenTaken;
  else if (hasElse) code = REASON.elseTaken;
  noteRan(run, path, reason(code));

  const [taken, other] = isThen ? ["then", "else"] : ["else", "then"];
  skip(run, raw[other], join(path, other));
  return runNested(run, raw[taken], join(path, taken));
}

/** A branch not taken: everything in it is "skipped". */
function skip(run: Run, value: unknown, path: string, section: Section = SECTION.action): void {
  markList(run, { section, value, path, status: STEP_STATUS.skipped });
}

function runChoose(run: Run, raw: Raw, path: string): End | null {
  const options = asList(raw.choose);
  let chosen: number | null = null;

  for (const [index, option] of options.entries()) {
    const optionPath = join(join(path, "choose"), index);
    const conditions = asRecord(option).conditions;
    const sequence = asRecord(option).sequence;

    // HA takes the first option whose conditions pass and does not look at the ones after it.
    if (chosen !== null) {
      skip(run, conditions, join(optionPath, "conditions"), SECTION.condition);
      skip(run, sequence, join(optionPath, "sequence"));
      continue;
    }
    const verdict = checkAll(run, {
      value: conditions,
      path: join(optionPath, "conditions"),
      stopsAtError: true,
    });
    if (verdict === VERDICT.pass) chosen = index;
    else skip(run, sequence, join(optionPath, "sequence"));
  }

  const hasDefault = raw.default !== undefined;
  const why =
    chosen !== null
      ? reason(REASON.optionChosen, { option: chosen + 1 })
      : reason(hasDefault ? REASON.defaultChosen : REASON.nothingChosen);
  noteRan(run, path, why);

  if (chosen === null) return runNested(run, raw.default, join(path, "default"));

  skip(run, raw.default, join(path, "default"));
  const sequence = asRecord(options[chosen]).sequence;
  return runNested(run, sequence, join(join(join(path, "choose"), chosen), "sequence"));
}

type Rounds = { times: number; status: StepStatus; isAnswered?: boolean };

function runRepeat(run: Run, raw: Raw, path: string): End | null {
  const repeat = asRecord(raw.repeat);
  const sequencePath = join(path, "repeat.sequence");
  const rounds = roundsOf(run, repeat, path);
  const traced = Math.min(rounds.times, MAX_TRACED_ROUNDS);

  record(run, {
    path,
    section: SECTION.action,
    status: rounds.status,
    ...(rounds.isAnswered ? { isAnswered: true } : {}),
    reason: reason(REASON.repeatTimes, { times: rounds.times, shown: traced }),
  });

  if (!traced) skip(run, repeat.sequence, sequencePath);
  for (let round = 0; round < traced; round += 1) {
    const end = runNested(run, repeat.sequence, sequencePath);
    if (end) return end;
  }
  return null;
}

/**
 * How many rounds a repeat runs. Count and lists are counted; `while` and `until` are checked once,
 * since the states never change in a dry run: when they would end the loop at once that is certain,
 * otherwise it is asked (taken as one round meanwhile).
 */
function roundsOf(run: Run, repeat: Raw, path: string): Rounds {
  const certain = (times: number): Rounds => ({ times, status: STEP_STATUS.ran });
  const asked = (type: string, least = 0) => askRounds(run, { path, type, raw: repeat, least });

  if ("count" in repeat) {
    const count = isTemplate(repeat.count) ? null : toNumber(repeat.count);
    return count === null || count < 0
      ? asked("count")
      : certain(Math.min(Math.floor(count), MAX_REPEAT_ANSWER));
  }
  if ("for_each" in repeat) {
    return Array.isArray(repeat.for_each) ? certain(repeat.for_each.length) : asked("for_each");
  }
  if ("while" in repeat) {
    const verdict = checkAll(run, {
      value: repeat.while,
      path: join(path, "repeat.while"),
      stopsAtError: true,
    });
    return verdict === VERDICT.pass ? asked("while") : certain(0);
  }
  if ("until" in repeat) {
    const verdict = checkAll(run, {
      value: repeat.until,
      path: join(path, "repeat.until"),
      stopsAtError: true,
    });
    return verdict === VERDICT.fail ? asked("until", 1) : certain(1);
  }
  return { times: 1, status: STEP_STATUS.unknown };
}

type AskRoundsOptions = { path: string; type: string; raw: unknown; least: number };

function askRounds(run: Run, { path, type, raw, least }: AskRoundsOptions): Rounds {
  const answer = ask(run, {
    id: path,
    kind: QUESTION_KIND.repeat,
    section: SECTION.action,
    type,
    assumed: 1,
    raw,
  });
  if (typeof answer !== "number") return { times: 1, status: STEP_STATUS.assumed };

  return {
    times: Math.max(least, Math.min(answer, MAX_REPEAT_ANSWER)),
    status: STEP_STATUS.ran,
    isAnswered: true,
  };
}

/** Branches run side by side in HA; here one after the other. A stop in one ends the run after all. */
function runParallel(run: Run, raw: Raw, path: string): End | null {
  noteRan(run, path);
  let end: End | null = null;

  for (const [index, item] of asList(raw.parallel).entries()) {
    const branchEnd = runAction(run, item, join(join(path, "parallel"), index));
    if (branchEnd && branchEnd !== END.conditionFailed) end ??= branchEnd;
  }
  return end;
}

/**
 * wait_for_trigger / wait_template: whether it comes is asked; meanwhile it is taken as coming. A
 * wait without a timeout that does not come never ends; with `continue_on_timeout: false` the run
 * ends when the time runs out.
 */
function runWait(run: Run, raw: Raw, path: string): End | null {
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
    return null;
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
    return END.waitsForever;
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
  return raw.continue_on_timeout === false ? END.timedOut : null;
}
