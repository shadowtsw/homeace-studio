import { isRecord } from "../../common/utils/record";
import { toSeconds } from "../../core/dryrun/values";
import type { HaContext, HaEntityRegistryEntry } from "../../ha/ha.types";
import {
  DEMO_DEFAULT_MAX_RUNS,
  DEMO_LIMITS,
  DEMO_RUN_MS,
  DEMO_STORED_TRACES,
} from "../demo.constants";
import type { DemoTrace, DemoTraceStep } from "../demo-traces";
import { filledIn } from "./blueprints";
import { setState, type FakeHaData } from "./data";
import { domainOf, flowKindOf, now, type FlowKind, type Payload } from "./shared";

/** A run in progress, or waiting for its turn (`queued`). */
export type DemoRun = {
  trace: DemoTrace;
  /** How long it takes once it is its turn. */
  durationMs: number;
  /** Null while it waits for its turn. */
  timer: NodeJS.Timeout | null;
  /** Tells whoever waits for the run that it is over. */
  release: () => void;
};

/** An automation or script that runs, with HA's rules for a start while it already runs. */
type RunningFlow = {
  ha: FakeHaData;
  kind: FlowKind;
  entry: HaEntityRegistryEntry;
  config: Payload;
  mode: string;
  /** How many runs at once; only `queued` and `parallel` have such a limit. */
  max: number | null;
  /** In the order they were started. */
  runs: DemoRun[];
};

export type DemoRunOptions = { ha: FakeHaData; entityId: string };

const UNAVAILABLE = "unavailable";
const MODE = { single: "single", restart: "restart", queued: "queued", parallel: "parallel" };

let runCount = 0;

/**
 * "Ausführen" in the demo: a run started by hand, like in HA. It lasts {@link DEMO_RUN_MS}, longer
 * with top-level waiting times ("delay"), and then each top-level action counts as done (the demo
 * runs nothing). HA keeps `trace.stored_traces` runs of each, the oldest go.
 *
 * Like HA it refuses a start the mode does not allow, without a word: the run history has it, the
 * state stays as it is. An entry HA could not load ("unavailable") is skipped, and nothing has it.
 *
 * @param call - Context of the service call that started it.
 * @returns Resolves when the run is over; at once for a refused one.
 */
export function startDemoRun({
  ha,
  entityId,
  call,
}: DemoRunOptions & { call: HaContext }): Promise<void> {
  const flow = flowOf({ ha, entityId });
  const state = ha.states.get(entityId)?.state;
  // No state: disabled in HA, which starts nothing then and says nothing (measured, Session 149)
  if (!flow || state === undefined || state === UNAVAILABLE) return Promise.resolve();

  const trace = newTrace({ flow, call });
  keepTrace({ flow, trace });

  if (isFull(flow)) {
    stopTrace({ trace, execution: flow.max === null ? "failed_single" : "failed_max_runs" });
    return Promise.resolve();
  }

  return new Promise((release) => {
    const replaced = flow.mode === MODE.restart ? [...flow.runs] : [];
    const run: DemoRun = { trace, durationMs: durationOf(flow.config), timer: null, release };
    flow.runs.push(run);
    for (const old of replaced) endRun({ flow, run: old, execution: "cancelled" });
    showRuns({ flow, startedBy: trace.context });
    if (flow.mode !== MODE.queued || flow.runs.length === 1) begin({ flow, run });
  });
}

/** Switching an automation or script off, changing or deleting it ends its runs, like in HA. */
export function stopDemoRuns({ ha, entityId }: DemoRunOptions): void {
  const flow = flowOf({ ha, entityId });
  if (!flow?.runs.length) return;

  for (const run of [...flow.runs]) endRun({ flow, run, execution: "cancelled" });
  showRuns({ flow });
}

function flowOf({ ha, entityId }: DemoRunOptions): RunningFlow | null {
  const kind = flowKindOf(domainOf(entityId));
  const entry = ha.registry.get(entityId);
  if (!kind || !entry) return null;

  const stored = ha.flowConfigs.get(kind)?.get(entry.unique_id) ?? {};
  const config = filledIn({ ha, kind, config: stored });
  const mode = typeof config.mode === "string" ? config.mode : MODE.single;
  const max = typeof config.max === "number" ? config.max : DEMO_DEFAULT_MAX_RUNS;
  const hasMax = mode === MODE.queued || mode === MODE.parallel;
  // The key stays when the entity gets another ID
  const key = `${kind}.${entry.unique_id}`;
  const runs = ha.runs.get(key) ?? [];
  ha.runs.set(key, runs);

  return {
    ha,
    kind,
    entry,
    config,
    mode,
    max: hasMax ? Math.min(max, DEMO_LIMITS.runsAtOnce) : null,
    runs,
  };
}

function isFull({ mode, max, runs }: RunningFlow): boolean {
  if (mode === MODE.single) return runs.length > 0;
  return max !== null && runs.length >= max;
}

function begin({ flow, run }: { flow: RunningFlow; run: DemoRun }): void {
  run.timer = setTimeout(() => {
    endRun({ flow, run, execution: "finished" });
    showRuns({ flow });
    const [next] = flow.runs;
    if (flow.mode === MODE.queued && next) begin({ flow, run: next });
  }, run.durationMs);
  run.timer.unref?.();
}

function endRun({
  flow,
  run,
  execution,
}: {
  flow: RunningFlow;
  run: DemoRun;
  execution: string;
}): void {
  if (run.timer) clearTimeout(run.timer);
  flow.runs.splice(flow.runs.indexOf(run), 1);
  if (execution === "finished") {
    for (const path of actionPaths(flow.config)) {
      run.trace.trace[path] = [{ path, timestamp: now(), result: {} }];
      run.trace.last_step = path;
    }
  }
  stopTrace({ trace: run.trace, execution });
  run.release();
}

/**
 * HA's run counters on the automation or script. `last_triggered` changes only with a start; an
 * automation's state stays, a script is `on` while it runs.
 */
function showRuns({ flow, startedBy }: { flow: RunningFlow; startedBy?: HaContext }): void {
  const { ha, kind, entry, mode, max, runs } = flow;
  const state = ha.states.get(entry.entity_id);
  if (!state) return;
  const scriptState = runs.length > 0 ? "on" : "off";

  setState({
    ha,
    entityId: entry.entity_id,
    value: kind === "script" ? scriptState : state.state,
    attributes: {
      mode,
      current: runs.length,
      ...(max === null ? {} : { max }),
      ...(startedBy ? { last_triggered: nowInMicroseconds() } : {}),
    },
    context: startedBy,
  });
}

/** Like HA's times, with microseconds: two starts never have the same one. */
function nowInMicroseconds(): string {
  const microseconds = String(runCount % 1000).padStart(3, "0");
  return now().replace("Z", `${microseconds}+00:00`);
}

// #region Traces
function newTrace({ flow, call }: { flow: RunningFlow; call: HaContext }): DemoTrace {
  const isAutomation = flow.kind === "automation";
  const startedAt = now();
  runCount += 1;

  return {
    domain: flow.kind,
    item_id: flow.entry.unique_id,
    run_id: `demo-live-run-${runCount}`,
    state: "running",
    script_execution: null,
    last_step: isAutomation ? "trigger" : null,
    timestamp: { start: startedAt, finish: null },
    trigger: "manual trigger",
    // A script runs in the context of the call, an automation in one of its own below it
    context: isAutomation
      ? { id: `demo-live-context-${runCount}`, parent_id: call.id, user_id: null }
      : call,
    trace: isAutomation ? { trigger: [stepAt({ path: "trigger", timestamp: startedAt })] } : {},
    // Like HA: the run keeps the flow it runs
    config: structuredClone(flow.config),
  };
}

function stepAt({ path, timestamp }: DemoTraceStep): DemoTraceStep {
  return { path, timestamp };
}

function stopTrace({ trace, execution }: { trace: DemoTrace; execution: string }): void {
  trace.state = "stopped";
  trace.script_execution = execution;
  trace.timestamp.finish = now();
}

function keepTrace({ flow, trace }: { flow: RunningFlow; trace: DemoTrace }): void {
  const { traces } = flow.ha.home;
  const stored = isRecord(flow.config.trace) ? flow.config.trace.stored_traces : undefined;
  const keep = typeof stored === "number" && stored > 0 ? stored : DEMO_STORED_TRACES;

  traces.push(trace);
  const ofThis = traces.filter(
    (item) => item.domain === trace.domain && item.item_id === trace.item_id,
  );
  for (const old of ofThis.slice(0, Math.max(0, ofThis.length - keep))) {
    traces.splice(traces.indexOf(old), 1);
  }
}

type TopLevelAction = { path: string; action: unknown };

/** The flow's top-level actions with HA's trace paths, disabled ones left out. */
function topLevelActions(config: Payload): TopLevelAction[] {
  const list = config.actions ?? config.action ?? config.sequence ?? [];
  const actions: unknown[] = Array.isArray(list) ? list : [list];

  return actions
    .map((action, index) => ({ path: `action/${index}`, action }))
    .filter(({ action }) => !(isRecord(action) && action.enabled === false));
}

function actionPaths(config: Payload): string[] {
  return topLevelActions(config).map(({ path }) => path);
}

/** Only waiting times at the top level count, up to {@link DEMO_LIMITS.runMs}. */
function durationOf(config: Payload): number {
  const waits = topLevelActions(config).map(({ action }) =>
    isRecord(action) ? (toSeconds(action.delay) ?? 0) : 0,
  );
  const waitMs = waits.reduce((sum, seconds) => sum + seconds * 1000, 0);

  return Math.min(Math.max(DEMO_RUN_MS, waitMs), DEMO_LIMITS.runMs);
}
// #endregion Traces
