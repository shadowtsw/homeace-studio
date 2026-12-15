// Copied from core/dryrun/conditions.ts by scripts/sync-core.mjs. Edit it there and run the script.
import {
  QUESTION_KIND,
  REASON,
  SECTION,
  STEP_STATUS,
  type Reason,
  type ReasonCode,
} from "./dryrunFormat";
import {
  ask,
  canStep,
  deeper,
  limitReason,
  markBlock,
  markRest,
  reason,
  record,
  type Run,
} from "./trace";
import {
  asList,
  asRecord,
  asText,
  clockText,
  entityIdsIn,
  isEntityId,
  isTemplate,
  join,
  param,
  stateOf,
  toEpochMs,
  toNumber,
  toSeconds,
  toSecondsOfDay,
  type Raw,
} from "./values";

/**
 * How a condition comes out, as HA sees it: "neutral" is a switched-off condition (it neither
 * passes nor fails a group), "error" is what HA raises for an unknown entity or a value that is no
 * number; groups and lists decide what an error means for them.
 */
export const VERDICT = { pass: "pass", fail: "fail", error: "error", neutral: "neutral" } as const;
export type Verdict = (typeof VERDICT)[keyof typeof VERDICT];

const GROUPS = ["and", "or", "not"] as const;
type Group = (typeof GROUPS)[number];

/** HA reads the state of these entities when a state condition names one as the wanted state. */
const INPUT_ENTITY = /^input_(?:select|text|number|boolean|datetime)\./;

/** Kinds the engine cannot work out without HA; they are asked and taken as passing meanwhile. */
const ASKED_KINDS = ["template", "sun", "zone", "device"];

/** Checks one condition and notes the result under its path. */
export function checkCondition(run: Run, value: unknown, path: string): Verdict {
  if (!canStep(run)) {
    record(run, {
      path,
      section: SECTION.condition,
      status: STEP_STATUS.notReached,
      reason: limitReason(),
    });
    return VERDICT.fail;
  }
  return deeper(run, () => checkInside(run, value, path));
}

function checkInside(run: Run, value: unknown, path: string): Verdict {
  // A plain string is HA's shorthand for a template condition.
  if (typeof value === "string") return askCondition(run, { path, type: "template", raw: value });

  const raw = asRecord(value);
  if (raw.enabled === false) {
    markBlock(run, {
      section: SECTION.condition,
      value: raw,
      path,
      status: STEP_STATUS.skipped,
      reasonCode: REASON.disabled,
    });
    return VERDICT.neutral;
  }

  // `condition: "{{ … }}"` is the same shorthand as a condition action.
  if (isTemplate(raw.condition)) return askCondition(run, { path, type: "template", raw });

  const kind = asText(raw.condition) ?? GROUPS.find((group) => group in raw) ?? "";
  if (isGroup(kind)) return checkGroup(run, { raw, path, group: kind });
  if (kind === "state") return checkState(run, raw, path);
  if (kind === "numeric_state") return checkNumber(run, raw, path);
  if (kind === "time") return checkTime(run, raw, path);
  if (kind === "trigger") return checkTrigger(run, raw, path);

  return askCondition(run, {
    path,
    type: kind || "unknown",
    raw,
    isKnown: ASKED_KINDS.includes(kind),
  });
}

const isGroup = (kind: string): kind is Group => (GROUPS as readonly string[]).includes(kind);

/**
 * Checks a list of conditions the way `if`, `choose` and the automation's own conditions do: all
 * must pass. It stops at the first one that fails, as HA does; the rest are "not reached".
 *
 * @param stopsAtError - `if` and `choose` stop at an error and take it as failed; the automation's
 *   own conditions go on and fail at the end.
 */
export function checkAll(
  run: Run,
  { value, path, stopsAtError }: { value: unknown; path: string; stopsAtError: boolean },
): Verdict {
  const items = asList(value);
  let hasError = false;

  for (const [index, item] of items.entries()) {
    const verdict = checkCondition(run, item, join(path, index));
    const ends = verdict === VERDICT.fail || (stopsAtError && verdict === VERDICT.error);
    if (verdict === VERDICT.error) hasError = true;

    if (ends) {
      markRest(run, {
        section: SECTION.condition,
        value,
        path,
        status: STEP_STATUS.notReached,
        from: index + 1,
      });
      return verdict;
    }
  }
  return hasError ? VERDICT.error : VERDICT.pass;
}

type GroupOptions = { raw: Raw; path: string; group: Group };

/** and / or / not, with HA's rules for errors: they decide only when nothing else did. */
function checkGroup(run: Run, { raw, path, group }: GroupOptions): Verdict {
  const listKey = "condition" in raw ? "conditions" : group;
  const listPath = join(path, listKey);
  const value = raw[listKey];
  const items = asList(value);
  let hasError = false;
  let decided: Verdict | null = null;

  for (const [index, item] of items.entries()) {
    const verdict = checkCondition(run, item, join(listPath, index));
    if (verdict === VERDICT.error) hasError = true;
    decided = decidedBy(group, verdict);

    if (decided) {
      markRest(run, {
        section: SECTION.condition,
        value,
        path: listPath,
        status: STEP_STATUS.notReached,
        from: index + 1,
      });
      break;
    }
  }

  const verdict = decided ?? undecidedVerdict({ hasError, group });
  const code = groupReason(group, verdict);
  noteChecked(run, { path, verdict, reason: reason(code) });
  return verdict;
}

/** The verdict one inner condition settles for its group, or null when the next one decides. */
function decidedBy(group: Group, verdict: Verdict): Verdict | null {
  if (group === "and" && verdict === VERDICT.fail) return VERDICT.fail;
  if (group === "or" && verdict === VERDICT.pass) return VERDICT.pass;
  if (group === "not" && verdict === VERDICT.pass) return VERDICT.fail;
  return null;
}

/** No condition decided it: an error is an error; else "or" found none that held and "and" none that failed. */
function undecidedVerdict({ hasError, group }: { hasError: boolean; group: Group }): Verdict {
  if (hasError) return VERDICT.error;
  return group === "or" ? VERDICT.fail : VERDICT.pass;
}

function groupReason(group: Group, verdict: Verdict): ReasonCode {
  if (verdict === VERDICT.error) return REASON.innerError;
  if (group === "and") return verdict === VERDICT.pass ? REASON.allPassed : REASON.oneFailed;
  if (group === "or") return verdict === VERDICT.pass ? REASON.onePassed : REASON.nonePassed;
  return verdict === VERDICT.pass ? REASON.nonePassed : REASON.onePassed;
}

type NoteOptions = { path: string; verdict: Verdict; reason: Reason };

function noteChecked(run: Run, { path, verdict, reason: why }: NoteOptions): void {
  record(run, {
    path,
    section: SECTION.condition,
    status: STEP_STATUS.ran,
    passed: verdict === VERDICT.pass,
    ...(verdict === VERDICT.error ? { isError: true } : {}),
    reason: why,
  });
}

type AskConditionOptions = { path: string; type: string; raw: unknown; isKnown?: boolean };

/** A condition the engine cannot work out: the answer decides, else it is taken as passing. */
function askCondition(run: Run, { path, type, raw, isKnown = true }: AskConditionOptions): Verdict {
  const answer = ask(run, {
    id: path,
    kind: QUESTION_KIND.condition,
    section: SECTION.condition,
    type,
    assumed: true,
    raw,
  });

  if (typeof answer === "boolean") {
    record(run, {
      path,
      section: SECTION.condition,
      status: STEP_STATUS.ran,
      passed: answer,
      isAnswered: true,
      reason: reason(REASON.answered, { type: param(type) }),
    });
    return answer ? VERDICT.pass : VERDICT.fail;
  }

  record(run, {
    path,
    section: SECTION.condition,
    status: isKnown ? STEP_STATUS.assumed : STEP_STATUS.unknown,
    passed: true,
    reason: reason(isKnown ? REASON.needsAnswer : REASON.unknownKind, { type: param(type) }),
  });
  return VERDICT.pass;
}

/** One entity's part of a state or numeric_state condition. */
type EntityCheck = { verdict: Verdict; reason: Reason };

function checkState(run: Run, raw: Raw, path: string): Verdict {
  const entityIds = entityIdsIn(raw.entity_id);
  const forSeconds = raw.for === undefined ? null : toSeconds(raw.for);
  const needsHeld = raw.for !== undefined;

  if (!entityIds.length || (needsHeld && forSeconds === null) || hasTemplate(raw.state)) {
    return askCondition(run, { path, type: "state", raw });
  }

  const checks = entityIds.map((entityId) =>
    stateFits(run, { raw, entityId, forSeconds: needsHeld ? forSeconds : null }),
  );
  if (checks.some((check) => check === null)) {
    return askCondition(run, { path, type: "state_for", raw });
  }
  return combine(run, { path, checks: checks as EntityCheck[], matchesAny: raw.match === "any" });
}

const hasTemplate = (value: unknown): boolean => asList(value).some(isTemplate);

type StateFitsOptions = { raw: Raw; entityId: string; forSeconds: number | null };

/** Null when `for` cannot be worked out (no clock, no time of the last change). */
function stateFits(run: Run, { raw, entityId, forSeconds }: StateFitsOptions): EntityCheck | null {
  const current = stateOf(run.states, entityId);
  if (!current) return missing(entityId);

  const attribute = asText(raw.attribute);
  const actual = attribute === undefined ? current.state : current.attributes?.[attribute];
  const expected: unknown[] = [];

  for (const wanted of asList(raw.state)) {
    if (typeof wanted === "string" && INPUT_ENTITY.test(wanted)) {
      const input = stateOf(run.states, wanted);
      if (!input) return missing(wanted);
      expected.push(input.state);
    } else {
      expected.push(attribute === undefined ? String(wanted) : wanted);
    }
  }

  const params = { entity: entityId, actual: param(actual), expected: param(expected) };
  if (!expected.some((value) => value === actual)) {
    return { verdict: VERDICT.fail, reason: reason(REASON.stateOther, params) };
  }
  if (forSeconds === null) {
    return { verdict: VERDICT.pass, reason: reason(REASON.stateFits, params) };
  }

  const changedAt = toEpochMs(current.lastChanged);
  if (!run.clock || changedAt === null) return null;

  // HA: now - for > last_changed
  const held = Math.max(0, Math.floor((run.clock.epochMs - changedAt) / 1000));
  const isHeld = run.clock.epochMs - forSeconds * 1000 > changedAt;
  return {
    verdict: isHeld ? VERDICT.pass : VERDICT.fail,
    reason: reason(isHeld ? REASON.heldLongEnough : REASON.heldTooShort, {
      ...params,
      held,
      needed: forSeconds,
    }),
  };
}

const missing = (entityId: string): EntityCheck => ({
  verdict: VERDICT.error,
  reason: reason(REASON.entityMissing, { entity: param(entityId) }),
});

type CombineOptions = { path: string; checks: EntityCheck[]; matchesAny: boolean };

/**
 * Several entities: all must pass (or one, with `match: any`). The reason shown is the entity that
 * decided: the first that failed, or the first that passed.
 */
function combine(run: Run, { path, checks, matchesAny }: CombineOptions): Verdict {
  const passed = checks.find((check) => check.verdict === VERDICT.pass);
  const failed = checks.find((check) => check.verdict === VERDICT.fail);
  const error = checks.find((check) => check.verdict === VERDICT.error);
  const deciding = matchesAny ? (passed ?? error ?? failed) : (failed ?? error ?? passed);
  const verdict = deciding?.verdict ?? VERDICT.pass;

  noteChecked(run, { path, verdict, reason: deciding?.reason ?? reason(REASON.allPassed) });
  return verdict;
}

function checkNumber(run: Run, raw: Raw, path: string): Verdict {
  const entityIds = entityIdsIn(raw.entity_id);
  if (
    !entityIds.length ||
    "value_template" in raw ||
    isTemplate(raw.above) ||
    isTemplate(raw.below)
  ) {
    return askCondition(run, { path, type: "numeric_state", raw });
  }

  const above = limitOf(run, raw.above);
  const below = limitOf(run, raw.below);
  const broken = [above, below].find((limit) => "error" in limit);
  if (broken && "error" in broken) {
    noteChecked(run, { path, verdict: VERDICT.error, reason: broken.error });
    return VERDICT.error;
  }

  const limits = {
    above: "value" in above ? above.value : null,
    below: "value" in below ? below.value : null,
  };
  const checks = entityIds.map((entityId) =>
    numberFits(run, { entityId, attribute: asText(raw.attribute), ...limits }),
  );
  return combine(run, { path, checks, matchesAny: false });
}

type Limit = { value: number | null } | { error: Reason };

/** `above` / `below`: a number, or an entity whose state is the number. */
function limitOf(run: Run, value: unknown): Limit {
  if (value === undefined || value === null) return { value: null };
  if (!isEntityId(value)) {
    const number = toNumber(value);
    return number === null
      ? { error: reason(REASON.notNumber, { entity: "", actual: param(value) }) }
      : { value: number };
  }

  const current = stateOf(run.states, value);
  if (!current) return { error: missing(value).reason };
  const number = toNumber(current.state);
  return number === null
    ? { error: reason(REASON.notNumber, { entity: value, actual: param(current.state) }) }
    : { value: number };
}

type NumberFitsOptions = {
  entityId: string;
  attribute: string | undefined;
  above: number | null;
  below: number | null;
};

function numberFits(
  run: Run,
  { entityId, attribute, above, below }: NumberFitsOptions,
): EntityCheck {
  const current = stateOf(run.states, entityId);
  if (!current) return missing(entityId);

  const actual = attribute === undefined ? current.state : current.attributes?.[attribute];
  const number = toNumber(actual);
  if (number === null) {
    return {
      verdict: VERDICT.error,
      reason: reason(REASON.notNumber, { entity: entityId, actual: param(actual) }),
    };
  }

  const fits = (above === null || number > above) && (below === null || number < below);
  return {
    verdict: fits ? VERDICT.pass : VERDICT.fail,
    reason: reason(fits ? REASON.numberFits : REASON.numberOutside, {
      entity: entityId,
      value: number,
      above: above ?? "",
      below: below ?? "",
    }),
  };
}

const DAY_END = 24 * 3600;

function checkTime(run: Run, raw: Raw, path: string): Verdict {
  const after = raw.after === undefined ? 0 : timeOf(run, raw.after);
  const before = raw.before === undefined ? DAY_END : timeOf(run, raw.before);
  if (!run.clock || after === null || before === null) {
    return askCondition(run, { path, type: "time", raw });
  }

  const now = run.clock.secondsOfDay;
  const weekdays = asList(raw.weekday).map(String);
  const params = {
    now: clockText(now),
    after: clockText(after),
    before: before === DAY_END ? "24:00:00" : clockText(before),
    weekdays: param(weekdays),
  };
  // HA: after < before is one span in the day; otherwise it runs over midnight.
  const isInside = after < before ? after <= now && now < before : !(before <= now && now < after);

  if (!isInside) {
    noteChecked(run, { path, verdict: VERDICT.fail, reason: reason(REASON.timeOutside, params) });
    return VERDICT.fail;
  }
  if (weekdays.length && !weekdays.includes(run.clock.weekday)) {
    noteChecked(run, { path, verdict: VERDICT.fail, reason: reason(REASON.weekdayOther, params) });
    return VERDICT.fail;
  }
  noteChecked(run, { path, verdict: VERDICT.pass, reason: reason(REASON.timeFits, params) });
  return VERDICT.pass;
}

/** A time of day from "HH:MM(:SS)" or an input_datetime; null for anything the engine cannot read. */
function timeOf(run: Run, value: unknown): number | null {
  if (typeof value === "string" && value.startsWith("input_datetime.")) {
    const current = stateOf(run.states, value);
    return current ? toSecondsOfDay(current.state) : null;
  }
  return isEntityId(value) ? null : toSecondsOfDay(value);
}

function checkTrigger(run: Run, raw: Raw, path: string): Verdict {
  const ids = asList(raw.id).map(String);
  const fired = run.triggerId;
  const fits = fired !== null && ids.includes(fired);
  const params = { fired: param(fired ?? ""), ids: param(ids) };

  noteChecked(run, {
    path,
    verdict: fits ? VERDICT.pass : VERDICT.fail,
    reason: reason(fits ? REASON.triggerFits : REASON.triggerOther, params),
  });
  return fits ? VERDICT.pass : VERDICT.fail;
}
