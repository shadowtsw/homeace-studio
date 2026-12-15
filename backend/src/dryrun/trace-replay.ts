import {
  OUTCOME,
  QUESTION_KIND,
  REASON,
  STEP_STATUS,
  WAIT_ANSWER,
  WEEKDAYS,
  type DryRunAnswer,
  type DryRunClock,
  type DryRunInput,
  type DryRunQuestion,
  type DryRunResult,
  type DryRunState,
  type DryRunTrigger,
  type Outcome,
} from "../core/dryrun/dryrunFormat";
import { ENTITY_ID } from "../core/entityId";

/**
 * Probelauf Paket 3: a real run from HA's trace, replayed by the engine and compared block by
 * block. Everything here is plain functions on HA's data; `dryrun-check.service.ts` fetches it.
 */

/** A run as HA's `trace/get` answers it (only the fields read here). */
export type HaRunTrace = {
  run_id: string;
  state: string;
  script_execution: string | null;
  timestamp: { start: string; finish: string | null };
  item_id?: string;
  /** The config this run used; a later change of the automation does not matter. */
  config?: unknown;
  trace?: Record<string, HaRunStep[]>;
};

export type HaRunStep = {
  path: string;
  result?: Record<string, unknown>;
  changed_variables?: Record<string, unknown>;
  error?: string;
};

/** HA's `history/history_during_period` in its short form: `s` state, `a` attributes, `lu`/`lc` seconds. */
export type HaHistory = Record<
  string,
  { s: string; a?: Record<string, unknown>; lu: number; lc?: number }[]
>;

type Raw = Record<string, unknown>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const keyIn = (raw: Raw, keys: string[]): string => keys.find((key) => key in raw) ?? keys[0] ?? "";

/** What a run's steps say, by the engine's block path. */
export type StepsByPath = Map<string, HaRunStep[]>;

/**
 * HA's step path in the engine's form: `action/1/if/condition/0` → `actions.1.if.0`. Null for steps
 * the engine has no block for (an entity inside a condition, the condition group of an option or
 * of `if`). The first part follows the key the config really uses (old `action` or new `actions`).
 */
export function enginePath(haPath: string, config: unknown): string | null {
  const raw = isRecord(config) ? config : {};
  const parts = haPath.split("/");
  const first = parts.shift();
  const top: Record<string, string> = {
    trigger: keyIn(raw, ["triggers", "trigger"]),
    condition: keyIn(raw, ["conditions", "condition"]),
    action: isScriptConfig(raw) ? "sequence" : keyIn(raw, ["actions", "action"]),
    sequence: "sequence",
  };
  if (!first || !(first in top) || (first === "trigger" && !parts.length)) return null;

  const out: (string | number)[] = [top[first] ?? first];
  let node: unknown = raw[top[first] ?? first];

  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index] ?? "";
    const next = parts[index + 1];

    // Entity steps inside a state / numeric_state condition: not a block of their own.
    if (part === "entity_id") return null;
    // `if/condition/0` → `if.0`; a bare `if` is the group of the if's conditions.
    if (part === "if") {
      if (next !== "condition") return null;
      out.push("if");
      node = isRecord(node) ? node.if : undefined;
      index += 1;
      continue;
    }
    // A single action as a branch of parallel: HA writes `parallel/0/sequence/0`.
    if (part === "sequence" && isRecord(node) && !("sequence" in node) && next === "0") {
      index += 1;
      continue;
    }

    const isNumber = /^\d+$/.test(part);
    out.push(isNumber ? Number(part) : part);
    node = stepInto(node, isNumber ? Number(part) : part);
  }

  // `choose/1` alone is the option's group of conditions.
  if (out.at(-2) === "choose" && typeof out.at(-1) === "number") return null;
  return out.join(".");
}

function stepInto(node: unknown, part: string | number): unknown {
  if (typeof part === "number") {
    if (Array.isArray(node)) return node[part];
    return part === 0 ? node : undefined;
  }
  return isRecord(node) ? node[part] : undefined;
}

function isScriptConfig(raw: Raw): boolean {
  return (
    "sequence" in raw && !["triggers", "trigger", "actions", "action"].some((key) => key in raw)
  );
}

/** The steps of a run by engine path, in the order HA recorded them. */
export function stepsByPath(trace: HaRunTrace): StepsByPath {
  const steps: StepsByPath = new Map();
  for (const [haPath, entries] of Object.entries(trace.trace ?? {})) {
    const path = enginePath(haPath, trace.config);
    if (!path) continue;
    steps.set(path, [...(steps.get(path) ?? []), ...entries]);
  }
  return steps;
}

const TRIGGER_STEP = /^trigger\/(\d+)$/;

/** Which trigger started the run; a run by hand checks conditions only when HA recorded them. */
export function triggerOf(trace: HaRunTrace): DryRunTrigger {
  const paths = Object.keys(trace.trace ?? {});
  const fired = paths.map((path) => TRIGGER_STEP.exec(path)).find(Boolean);

  if (fired) {
    const step = trace.trace?.[fired[0]]?.[0];
    const variable = step?.changed_variables?.trigger;
    const entityId =
      isRecord(variable) && typeof variable.entity_id === "string" ? variable.entity_id : undefined;
    return entityId
      ? { kind: "trigger", index: Number(fired[1]), entityId }
      : { kind: "trigger", index: Number(fired[1]) };
  }
  return { kind: "manual", withConditions: paths.some((path) => path.startsWith("condition/")) };
}

/** The new state the trigger saw, exact from the trace (better than the history for that entity). */
export function triggerState(trace: HaRunTrace): { entityId: string; state: DryRunState } | null {
  const step = Object.entries(trace.trace ?? {}).find(([path]) => TRIGGER_STEP.test(path))?.[1][0];
  const variable = step?.changed_variables?.trigger;
  if (
    !isRecord(variable) ||
    typeof variable.entity_id !== "string" ||
    !isRecord(variable.to_state)
  ) {
    return null;
  }
  const to = variable.to_state;
  return {
    entityId: variable.entity_id,
    state: {
      state: String(to.state),
      attributes: isRecord(to.attributes) ? to.attributes : {},
      ...(typeof to.last_changed === "string" ? { lastChanged: to.last_changed } : {}),
    },
  };
}

/** The states at `at` (ms): for each entity its last entry not after that moment. */
export function statesAt(history: HaHistory, at: number): Record<string, DryRunState> {
  const states: Record<string, DryRunState> = {};
  for (const [entityId, entries] of Object.entries(history)) {
    const before = entries.filter((entry) => entry.lu * 1000 <= at);
    const entry = before.at(-1) ?? entries[0];
    if (!entry) continue;
    states[entityId] = {
      state: entry.s,
      attributes: entry.a ?? {},
      lastChanged: (entry.lc ?? entry.lu) * 1000,
    };
  }
  return states;
}

const WEEKDAY_SHORT: Record<string, DryRunClock["weekday"]> = {
  Mon: "mon",
  Tue: "tue",
  Wed: "wed",
  Thu: "thu",
  Fri: "fri",
  Sat: "sat",
  Sun: "sun",
};

/** "Now" of the run in the home's time zone. */
export function clockAt(iso: string, timeZone: string): DryRunClock | null {
  const epochMs = Date.parse(iso);
  if (Number.isNaN(epochMs)) return null;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(epochMs));
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  const weekday = WEEKDAY_SHORT[part("weekday")];
  if (!weekday || !WEEKDAYS.includes(weekday)) return null;

  const seconds =
    Number(part("hour")) * 3600 + Number(part("minute")) * 60 + Number(part("second"));
  return { epochMs, weekday, secondsOfDay: seconds };
}

const MAX_ENTITIES = 200;

/** Every entity id the config names anywhere (for the history call). */
export function entityIdsOf(config: unknown): string[] {
  const found = new Set<string>();
  const walk = (value: unknown, depth: number) => {
    if (found.size >= MAX_ENTITIES || depth > 30) return;
    if (typeof value === "string") {
      if (ENTITY_ID.test(value)) found.add(value);
      return;
    }
    if (Array.isArray(value)) value.forEach((item) => walk(item, depth + 1));
    else if (isRecord(value)) Object.values(value).forEach((item) => walk(item, depth + 1));
  };
  walk(config, 0);
  return [...found];
}

/** The engine's input for this run; answers come from the trace afterwards. */
export function inputFromTrace({
  trace,
  history,
  timeZone,
}: {
  trace: HaRunTrace;
  history: HaHistory;
  timeZone: string;
}): DryRunInput {
  const at = Date.parse(trace.timestamp.start);
  const states = statesAt(history, at);
  const fired = triggerState(trace);
  if (fired) states[fired.entityId] = fired.state;

  const clock = clockAt(trace.timestamp.start, timeZone);
  return {
    config: trace.config,
    states,
    trigger: triggerOf(trace),
    ...(clock ? { clock } : {}),
  };
}

/**
 * What HA decided where the engine asks: condition results, how many rounds a repeat ran, whether
 * a wait ended by itself. These answers are marked "answered" and never count as hits.
 */
export function answersFromTrace(
  questions: DryRunQuestion[],
  steps: StepsByPath,
): Record<string, DryRunAnswer> {
  const answers: Record<string, DryRunAnswer> = {};

  for (const question of questions) {
    if (question.kind === QUESTION_KIND.condition) {
      const result = steps.get(question.id)?.[0]?.result?.result;
      if (typeof result === "boolean") answers[question.id] = result;
    }
    if (question.kind === QUESTION_KIND.repeat && steps.has(question.id)) {
      answers[question.id] = steps.get(`${question.id}.repeat.sequence.0`)?.length ?? 0;
    }
    if (question.kind === QUESTION_KIND.wait) {
      const wait = steps.get(question.id)?.[0]?.result?.wait;
      if (isRecord(wait)) {
        const comes = wait.completed === true || isRecord(wait.trigger);
        answers[question.id] = comes ? WAIT_ANSWER.comes : WAIT_ANSWER.timeout;
      }
    }
  }
  return answers;
}

/** How HA ends a run → the engine outcomes that mean the same. */
const OUTCOMES_OF: Record<string, Outcome[]> = {
  finished: [OUTCOME.done],
  failed_conditions: [OUTCOME.conditionsFailed],
  aborted: [OUTCOME.stoppedByCondition, OUTCOME.stoppedWithError, OUTCOME.timedOut],
  finished_stopped: [OUTCOME.stopped],
  error: [OUTCOME.stoppedWithError],
};

/** Runs whose trace is complete enough to compare. */
export function isComparable(trace: HaRunTrace): boolean {
  return trace.state !== "running" && (trace.script_execution ?? "") in OUTCOMES_OF;
}

export const MISS_KIND = {
  /** The engine runs a block HA did not, or the other way round. */
  reached: "reached",
  /** Both checked a condition, with different results. */
  passed: "passed",
  /** A block ran a different number of times. */
  runs: "runs",
  /** HA recorded a step the engine has no block for (a path the replay cannot map). */
  onlyHa: "onlyHa",
  /** The run ends differently. */
  outcome: "outcome",
  /** Different calls (service, scene, event), counted by name. */
  calls: "calls",
} as const;
export type MissKind = (typeof MISS_KIND)[keyof typeof MISS_KIND];

export type Miss = { path: string; kind: MissKind; engine: string; ha: string };

/**
 * The first step HA marked with an error (a template that gave no list, a call that failed). The
 * engine never runs anything, so it cannot know such errors; these runs are counted on their own
 * ("Fehler in HA"), neither as hit nor as miss.
 */
export function haErrorOf(trace: HaRunTrace): { path: string; error: string } | null {
  for (const [path, entries] of Object.entries(trace.trace ?? {})) {
    const failed = entries.find((entry) => typeof entry.error === "string" && entry.error);
    if (failed?.error) return { path, error: failed.error.slice(0, 200) };
  }
  return null;
}

export type RunComparison = {
  /** Blocks the engine worked out itself (not assumed, not answered from the trace). */
  blocks: number;
  blocksHit: number;
  /** Blocks without a state in the history: not counted as hit or miss. */
  notCheckable: number;
  isHit: boolean;
  misses: Miss[];
};

const RAN = STEP_STATUS.ran;
const NOT_COUNTED: string[] = [STEP_STATUS.assumed, STEP_STATUS.open, STEP_STATUS.unknown];

/** Compares the engine's result for a run with what HA recorded. */
export function compareRun({
  trace,
  result,
  steps,
}: {
  trace: HaRunTrace;
  result: DryRunResult;
  steps: StepsByPath;
}): RunComparison {
  const misses: Miss[] = [];
  let blocks = 0;
  let notCheckable = 0;

  for (const block of Object.values(result.blocks)) {
    if (NOT_COUNTED.includes(block.status) || block.isAnswered) continue;
    if (block.reason?.code === REASON.entityMissing || block.reason?.code === REASON.limitReached) {
      notCheckable += 1;
      continue;
    }
    blocks += 1;

    const haSteps = steps.get(block.path) ?? [];
    const engineRan = block.status === RAN;
    // HA records no step of its own for a plain container (a sequence inside parallel), only
    // the steps inside it.
    const haRan = haSteps.length > 0 || hasStepInside(steps, block.path);
    if (engineRan !== haRan) {
      misses.push({
        path: block.path,
        kind: MISS_KIND.reached,
        engine: block.status,
        ha: haRan ? "ran" : "notRun",
      });
      continue;
    }
    if (!engineRan || !haSteps.length) continue;

    const haPassed = haSteps[0]?.result?.result;
    if (block.passed !== undefined && typeof haPassed === "boolean" && block.passed !== haPassed) {
      misses.push({
        path: block.path,
        kind: MISS_KIND.passed,
        engine: String(block.passed),
        ha: String(haPassed),
      });
      continue;
    }
    if (block.runs !== Math.min(haSteps.length, 10) && block.passed === undefined) {
      misses.push({
        path: block.path,
        kind: MISS_KIND.runs,
        engine: String(block.runs),
        ha: String(haSteps.length),
      });
    }
  }

  for (const path of steps.keys()) {
    if (!(path in result.blocks))
      misses.push({ path, kind: MISS_KIND.onlyHa, engine: "-", ha: "ran" });
  }

  const allowed = OUTCOMES_OF[trace.script_execution ?? ""] ?? [];
  if (!allowed.includes(result.outcome)) {
    misses.push({
      path: "",
      kind: MISS_KIND.outcome,
      engine: result.outcome,
      ha: trace.script_execution ?? "",
    });
  }

  const engineCalls = countNames(result.calls.flatMap(callKey));
  const haCalls = countNames([...steps.values()].flat().flatMap(haCallKey));
  if (engineCalls !== haCalls) {
    misses.push({ path: "", kind: MISS_KIND.calls, engine: engineCalls, ha: haCalls });
  }

  const blockMisses = misses.filter(
    (miss) => miss.kind !== MISS_KIND.outcome && miss.kind !== MISS_KIND.calls,
  );
  return {
    blocks,
    blocksHit: blocks - blockMisses.filter((miss) => miss.kind !== MISS_KIND.onlyHa).length,
    notCheckable,
    isHit: misses.length === 0,
    misses,
  };
}

function hasStepInside(steps: StepsByPath, path: string): boolean {
  return [...steps.keys()].some((stepPath) => stepPath.startsWith(`${path}.`));
}

function callKey(call: DryRunResult["calls"][number]): string[] {
  if (call.kind === "service") return [call.name];
  if (call.kind === "scene") return ["scene.turn_on"];
  if (call.kind === "event") return [`event:${call.name}`];
  // Device actions: HA's trace does not name them alike; left out on both sides.
  return [];
}

function haCallKey(step: HaRunStep): string[] {
  const result = step.result ?? {};
  const params = isRecord(result.params) ? result.params : null;
  if (params && typeof params.domain === "string" && typeof params.service === "string") {
    return [`${params.domain}.${params.service}`];
  }
  if (typeof result.event === "string" && !("delay" in result)) return [`event:${result.event}`];
  return [];
}

/** "a×2, b×1", sorted, for comparing and for the report. */
function countNames(names: string[]): string {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, count]) => `${name}×${count}`)
    .join(", ");
}
