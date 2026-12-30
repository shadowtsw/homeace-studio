// Copied from core/dryrun/trace.ts by scripts/sync-core.mjs. Edit it there and run the script.
import {
  MAX_DEPTH,
  MAX_STEPS,
  QUESTION_KIND,
  REASON,
  SECTION,
  STEP_STATUS,
  WAIT_ANSWER,
  type BlockResult,
  type DryRunAnswer,
  type DryRunCall,
  type DryRunClock,
  type DryRunQuestion,
  type DryRunState,
  type QuestionKind,
  type Reason,
  type ReasonCode,
  type Section,
  type StepStatus,
} from "./dryrunFormat";
import { WAIT_BRANCHES } from "../flow/waitBranches";
import { asList, asRecord, hasOwn, isRecord, join, type Raw } from "./values";

/** What one run collects while it walks the config. */
export type Run = {
  states: Record<string, DryRunState>;
  clock: DryRunClock | null;
  answers: Record<string, DryRunAnswer>;
  /** The id of the trigger that started the run; null for a manual run. */
  triggerId: string | null;
  blocks: Map<string, BlockResult>;
  calls: DryRunCall[];
  questions: Map<string, DryRunQuestion>;
  steps: number;
  depth: number;
  isLimitReached: boolean;
};

/** Stronger statuses win when a block is met more than once (inside a repeat, after a mark). */
const STATUS_RANK: Record<StepStatus, number> = {
  [STEP_STATUS.notReached]: 1,
  [STEP_STATUS.skipped]: 2,
  [STEP_STATUS.unknown]: 3,
  [STEP_STATUS.assumed]: 4,
  [STEP_STATUS.open]: 5,
  [STEP_STATUS.ran]: 6,
};

/** The statuses that count as "it ran". */
const RAN_STATUSES: readonly StepStatus[] = [
  STEP_STATUS.ran,
  STEP_STATUS.assumed,
  STEP_STATUS.open,
  STEP_STATUS.unknown,
];

export function reason(code: ReasonCode, params: Reason["params"] = {}): Reason {
  return { code, params };
}

/**
 * Why a repeat ran as often as it did. A `while` without a condition (or with only disabled ones) counts as met in HA, so it
 * repeats until HA stops it after 10,000 rounds; that has its own code, so a view can say so.
 */
export function repeatReason(repeat: Raw, params: Reason["params"]): Reason {
  // Disabled conditions count as none: HA skips them (counter-review G3)
  const isWithoutCondition =
    Array.isArray(repeat.while) && repeat.while.every((item) => asRecord(item).enabled === false);

  return reason(isWithoutCondition ? REASON.repeatWhileEmpty : REASON.repeatTimes, params);
}

export type RecordOptions = Omit<BlockResult, "runs">;

/** Notes what happened to one block. */
export function record(run: Run, entry: RecordOptions): void {
  const ran = RAN_STATUSES.includes(entry.status) ? 1 : 0;
  const existing = run.blocks.get(entry.path);

  if (!existing) {
    run.blocks.set(entry.path, { ...entry, runs: ran });
    return;
  }

  existing.runs += ran;
  if (STATUS_RANK[entry.status] > STATUS_RANK[existing.status]) {
    run.blocks.set(entry.path, { ...entry, runs: existing.runs });
  }
}

/**
 * Counts one step; false when the run is too long or too deep, then the caller stops there. The
 * config comes from outside, so its size never decides how much work the engine does.
 */
export function canStep(run: Run): boolean {
  if (run.isLimitReached) return false;

  run.steps += 1;
  if (run.steps > MAX_STEPS || run.depth > MAX_DEPTH) run.isLimitReached = true;
  return !run.isLimitReached;
}

/** Runs `work` one level deeper. */
export function deeper<T>(run: Run, work: () => T): T {
  run.depth += 1;
  try {
    return work();
  } finally {
    run.depth -= 1;
  }
}

export type AskOptions = {
  id: string;
  kind: QuestionKind;
  section: Section;
  type: string;
  assumed: DryRunAnswer;
  raw: unknown;
};

/** The answer to a question, or undefined; notes the question either way. */
export function ask(run: Run, options: AskOptions): DryRunAnswer | undefined {
  const answer = answerOf(run, options);
  if (!run.questions.has(options.id)) {
    run.questions.set(options.id, answer === undefined ? options : { ...options, answer });
  }
  return answer;
}

/** An answer only counts when it fits the question; anything else is ignored. */
function answerOf(run: Run, { id, kind }: AskOptions): DryRunAnswer | undefined {
  if (!hasOwn(run.answers, id)) return undefined;

  const answer = run.answers[id];
  if (kind === QUESTION_KIND.condition) return typeof answer === "boolean" ? answer : undefined;
  if (kind === QUESTION_KIND.repeat) {
    return typeof answer === "number" && Number.isInteger(answer) && answer >= 0
      ? answer
      : undefined;
  }
  return answer === WAIT_ANSWER.comes || answer === WAIT_ANSWER.timeout ? answer : undefined;
}

/** One list of blocks inside a block, for marking. */
type Children = { section: Section; value: unknown; path: string };

/** The lists inside a condition: groups (`condition: and`, or the `and:` shorthand). */
function conditionChildren(value: unknown, path: string): Children[] {
  if (!isRecord(value)) return [];

  const shorthand = ["and", "or", "not"].filter((key) => key in value && !("condition" in value));
  return [
    ...("conditions" in value
      ? [{ section: SECTION.condition, value: value.conditions, path: join(path, "conditions") }]
      : []),
    ...shorthand.map((key) => ({
      section: SECTION.condition,
      value: value[key],
      path: join(path, key),
    })),
  ];
}

/** The lists inside an action: branches, options, the repeated sequence, waited-for triggers. */
function actionChildren(raw: Raw, path: string): Children[] {
  const lists: Children[] = [];
  const add = (section: Section, value: unknown, at: string) => {
    if (value !== undefined) lists.push({ section, value, path: at });
  };

  if ("condition" in raw) return conditionChildren(raw, path);

  add(SECTION.condition, raw.if, join(path, "if"));
  add(SECTION.action, raw.then, join(path, "then"));
  add(SECTION.action, raw.else, join(path, "else"));
  asList(raw.choose).forEach((option, index) => {
    const at = join(join(path, "choose"), index);
    add(SECTION.condition, asRecord(option).conditions, join(at, "conditions"));
    add(SECTION.action, asRecord(option).sequence, join(at, "sequence"));
  });
  add(SECTION.action, raw.default, join(path, "default"));
  if (isRecord(raw.repeat)) {
    const repeat = raw.repeat;
    add(SECTION.condition, repeat.while, join(path, "repeat.while"));
    add(SECTION.condition, repeat.until, join(path, "repeat.until"));
    add(SECTION.action, repeat.sequence, join(path, "repeat.sequence"));
  }
  add(SECTION.action, raw.parallel, join(path, "parallel"));
  add(SECTION.action, raw.sequence, join(path, "sequence"));
  add(SECTION.trigger, raw.wait_for_trigger, join(path, "wait_for_trigger"));
  for (const key of WAIT_BRANCHES) add(SECTION.action, raw[key], join(path, key));
  return lists;
}

export type MarkOptions = {
  section: Section;
  value: unknown;
  path: string;
  status: StepStatus;
  reasonCode?: ReasonCode;
};

/**
 * Gives every block of a list, and every block inside them, one status: the branch not taken is
 * "skipped", what comes after the end is "not reached". Nothing is checked or called.
 */
export function markList(run: Run, options: MarkOptions): void {
  asList(options.value).forEach((item, index) => {
    markBlock(run, { ...options, value: item, path: join(options.path, index) });
  });
}

export function markBlock(
  run: Run,
  { section, value, path, status, reasonCode }: MarkOptions,
): void {
  if (run.depth > MAX_DEPTH) return;

  record(run, { path, section, status, ...(reasonCode ? { reason: reason(reasonCode) } : {}) });
  let children: Children[] = [];
  if (section === SECTION.action && isRecord(value)) children = actionChildren(value, path);
  else if (section === SECTION.condition) children = conditionChildren(value, path);
  deeper(run, () => {
    for (const child of children) markList(run, { ...child, status, reasonCode });
  });
}

/** Marks the items of a list from `from` on. */
export function markRest(run: Run, options: MarkOptions & { from: number }): void {
  asList(options.value).forEach((item, index) => {
    if (index < options.from) return;
    markBlock(run, { ...options, value: item, path: join(options.path, index) });
  });
}

export function limitReason(): Reason {
  return reason(REASON.limitReached);
}
