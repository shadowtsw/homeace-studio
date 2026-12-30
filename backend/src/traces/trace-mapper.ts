import { isRecord } from "../common/utils/record";
import type { FlowKind } from "../editor/editor.model";
import { hidesRecordOf, type HidesRecord } from "../hidden-texts/hidden-text";
import {
  hiddenValuesInRun,
  shownError,
  type ShownError,
  shownStepResult,
  shownTriggerStates,
  type TriggerStates,
} from "./hidden-run-values";
import { configAtRunOf, type FlowPart } from "./run-config";
import {
  RUN_CONFIG,
  RUN_RESULT,
  type Run,
  type RunResult,
  type RunStart,
  type RunStep,
} from "./traces.model";

/**
 * A run as HA's `trace/get` answers it (only the fields we read); trace/list leaves out `trace`.
 */
export type HaTrace = {
  run_id: string;
  state: string;
  script_execution: string | null;
  last_step: string | null;
  timestamp: { start: string; finish: string | null };
  trigger?: string;
  error?: string;
  context?: { parent_id?: string | null; user_id?: string | null };
  trace?: Record<string, HaTraceStep[]>;
  /** The flow as HA ran it (filled in from its blueprint); not in `trace/list`. */
  config?: Record<string, unknown>;
};

type HaTraceStep = {
  path: string;
  timestamp: string;
  result?: Record<string, unknown>;
  changed_variables?: Record<string, unknown>;
  error?: string;
};

const EXECUTION_RESULT: Record<string, RunResult> = {
  finished: RUN_RESULT.finished,
  failed_conditions: RUN_RESULT.conditionsFailed,
  failed_single: RUN_RESULT.ignored,
  failed_max_runs: RUN_RESULT.ignored,
  error: RUN_RESULT.error,
  cancelled: RUN_RESULT.cancelled,
  aborted: RUN_RESULT.stopped,
  finished_stopped: RUN_RESULT.stopped,
};

const TRIGGER_PATH = /^trigger\/(\d+)$/;
/**
 * The step of a run started with "Ausführen" (`automation.trigger`): HA records it without a trigger
 * number. HA calls such a run "manually triggered", also when an action called `automation.trigger`.
 */
const MANUAL_TRIGGER_PATH = "trigger";

const record = (value: unknown): Record<string, unknown> | null => (isRecord(value) ? value : null);
const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

function resultOf(trace: HaTrace): RunResult {
  if (trace.state === "running") return RUN_RESULT.running;
  return EXECUTION_RESULT[trace.script_execution ?? ""] ?? RUN_RESULT.unknown;
}

/** The trigger that started a run; null for one that none of its own started. */
type OwnTrigger = TriggerStates & { index: number; description: string | null };

function ownTriggerOf(steps: HaTraceStep[]): OwnTrigger | null {
  const triggerStep = steps.find((step) => TRIGGER_PATH.test(step.path));
  const trigger = record(record(triggerStep?.changed_variables)?.trigger);
  if (!triggerStep || !trigger) return null;

  return {
    index: Number(TRIGGER_PATH.exec(triggerStep.path)?.[1]),
    entityId: text(trigger.entity_id),
    from: record(trigger.from_state),
    to: record(trigger.to_state),
    description: text(trigger.description),
  };
}

function startOf({
  trace,
  trigger,
  steps,
  hides,
}: {
  trace: HaTrace;
  trigger: OwnTrigger | null;
  steps: HaTraceStep[];
  hides: HidesRecord;
}): RunStart {
  if (trigger) {
    return {
      triggerIndex: trigger.index,
      entityId: trigger.entityId,
      ...shownTriggerStates({ trigger, hides }),
      description: trigger.description ?? trace.trigger ?? null,
      by: "trigger",
    };
  }

  return {
    triggerIndex: null,
    entityId: null,
    from: null,
    to: null,
    description: trace.trigger ?? null,
    by: startedBy({ trace, steps }),
  };
}

/**
 * Who started a run that no trigger of its own started. An automation run by hand still carries a
 * `parent_id` (the context of the service call), so its manual trigger step is checked first.
 */
function startedBy({ trace, steps }: { trace: HaTrace; steps: HaTraceStep[] }): RunStart["by"] {
  if (steps.some((step) => step.path === MANUAL_TRIGGER_PATH)) return "user";
  if (trace.context?.parent_id) return "flow";

  return trace.context?.user_id ? "user" : "unknown";
}

/** Today's flow, to tell whether a run ran it (`configAtRun`); `part` null when HomeAce has none. */
export type TodaysFlow = { kind: FlowKind; part: FlowPart | null };

export type ToRunOptions = {
  today?: TodaysFlow;
  /** Whose values stay hidden; left out, those of every text helper. */
  hides?: HidesRecord;
  /** The hidden values of right now (hiddenInRunsOf), left out of errors wherever they stand. */
  values?: readonly string[];
};

/** Whether HA wrote an error into a run: the text may hold any value, also of a helper not named. */
export function hasErrorText({ error, trace }: HaTrace): boolean {
  const steps = Object.values(trace ?? {}).flat();
  return Boolean(error) || steps.some((step) => step.error);
}

/**
 * HA's trace in our shape: a result word, what started it, whether it ran today's flow, and the
 * steps in time order. Without `today` (or a config in the trace) `configAtRun` is `unknown`.
 */
export function toRun(
  trace: HaTrace,
  { today, hides = hidesRecordOf([]), values = [] }: ToRunOptions = {},
): Run {
  const { config } = trace;
  const steps = Object.values(trace.trace ?? {})
    .flat()
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const trigger = ownTriggerOf(steps);
  const known = [...values, ...hiddenValuesInRun({ trigger, steps, config, hides })];
  // A run without its flow (only HA's summary is left): today's tells whether it has such a helper
  const errorOf = (error: string | undefined): ShownError =>
    shownError({ error, config: config ?? today?.part, hides, values: known });

  return {
    runId: trace.run_id,
    startedAt: trace.timestamp.start,
    finishedAt: trace.timestamp.finish,
    result: resultOf(trace),
    lastStep: trace.last_step,
    ...errorOf(trace.error),
    start: startOf({ trace, trigger, steps, hides }),
    configAtRun: today
      ? configAtRunOf({ kind: today.kind, ran: config, current: today.part })
      : RUN_CONFIG.unknown,
    steps: steps.map((step): RunStep => ({
      path: step.path,
      at: step.timestamp,
      result: shownStepResult({ path: step.path, result: step.result, config, hides }),
      ...errorOf(step.error),
    })),
  };
}
