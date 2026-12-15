import { isRecord } from "../../common/utils/record";
import { DEMO_RUN_MS, DEMO_STORED_TRACES } from "../demo.constants";
import type { DemoTrace, DemoTraceStep } from "../demo-traces";
import { setState, type FakeHaData } from "./data";
import { domainOf, now, type Payload } from "./shared";

const RUN_DOMAINS = new Set(["automation", "script"]);

let runCount = 0;

/** The flow's top-level actions as HA's trace paths, disabled ones left out. */
function actionPaths(config: Payload | undefined): string[] {
  const list = config?.actions ?? config?.action ?? config?.sequence ?? [];
  const actions: unknown[] = Array.isArray(list) ? list : [list];

  return actions.flatMap((action, index) =>
    isRecord(action) && action.enabled === false ? [] : [`action/${index}`],
  );
}

/** HA's run counters on the automation or script: they change, its state stays. */
function setRunning({
  ha,
  entityId,
  running,
}: {
  ha: FakeHaData;
  entityId: string;
  running: number;
}): void {
  const state = ha.states.get(entityId);
  if (!state) return;

  setState({
    ha,
    entityId,
    value: state.state,
    attributes: running > 0 ? { current: running, last_triggered: now() } : { current: running },
  });
}

/**
 * "Ausführen" (`automation.trigger`, `script.turn_on`) in the demo: a run started by hand, like in
 * HA. It runs for {@link DEMO_RUN_MS} and then each top-level action counts as done (the demo runs
 * nothing). HA keeps `trace.stored_traces` runs of each, the oldest go.
 */
export function startDemoRun({ ha, entityId }: { ha: FakeHaData; entityId: string }): void {
  const domain = domainOf(entityId);
  const entry = ha.registry.get(entityId);
  if (!RUN_DOMAINS.has(domain) || !entry) return;

  const kind = domain as "automation" | "script";
  const config = ha.flowConfigs.get(kind)?.get(entry.unique_id);
  const stored = (config?.trace as { stored_traces?: unknown } | undefined)?.stored_traces;
  const keep = typeof stored === "number" && stored > 0 ? stored : DEMO_STORED_TRACES;
  const startedAt = now();
  runCount += 1;
  const step = (path: string, extra: Partial<DemoTraceStep> = {}): DemoTraceStep => ({
    path,
    timestamp: startedAt,
    ...extra,
  });
  const trace: DemoTrace = {
    domain: kind,
    item_id: entry.unique_id,
    run_id: `demo-live-run-${runCount}`,
    state: "running",
    script_execution: null,
    last_step: kind === "automation" ? "trigger" : null,
    timestamp: { start: startedAt, finish: null },
    trigger: "manual trigger",
    context: { id: `demo-live-context-${runCount}`, parent_id: "demo-call", user_id: null },
    trace: kind === "automation" ? { trigger: [step("trigger")] } : {},
  };

  ha.home.traces.push(trace);
  const ofThis = ha.home.traces.filter(
    (item) => item.domain === kind && item.item_id === entry.unique_id,
  );
  for (const old of ofThis.slice(0, Math.max(0, ofThis.length - keep))) {
    ha.home.traces.splice(ha.home.traces.indexOf(old), 1);
  }
  setRunning({ ha, entityId, running: 1 });

  setTimeout(() => {
    const finishedAt = now();
    const paths = actionPaths(config);
    for (const path of paths) trace.trace[path] = [{ path, timestamp: finishedAt, result: {} }];
    trace.state = "stopped";
    trace.script_execution = "finished";
    trace.last_step = paths.at(-1) ?? trace.last_step;
    trace.timestamp.finish = finishedAt;
    setRunning({ ha, entityId, running: 0 });
  }, DEMO_RUN_MS).unref?.();
}
