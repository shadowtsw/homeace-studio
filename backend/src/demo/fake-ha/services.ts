import { HaCommandError } from "../../ha/ha-command.error";
import type { HaContext, HaServiceAnswer } from "../../ha/ha.types";
import { setState, type FakeHaData } from "./data";
import { callHelperService, isHelperValueDomain } from "./helper-values";
import { startDemoRun, stopDemoRuns } from "./runs";
import { applyScene } from "./scenes";
import { GET_SCHEDULE, SCHEDULE_TYPE, scheduleWeeks } from "./schedules";
import { isSetUp, reloadFlows } from "./set-up";
import { domainOf, ERROR_CODE, now, type Payload } from "./shared";
import { callSwitchAs, mirrorSwitchAs } from "./switch-as";

/** Service calls that change a state, by service name. */
const STATE_BY_SERVICE: Partial<Record<string, string>> = {
  turn_on: "on",
  turn_off: "off",
  open_cover: "open",
  close_cover: "closed",
  open_valve: "open",
  close_valve: "closed",
};
const STATE_OFF = "off";

/** The services of HA's integration "script"; any other one is the key of a script. */
const RELOAD = "reload";
const SCRIPT_SERVICES: ReadonlySet<string> = new Set(["turn_on", "turn_off", "toggle", RELOAD]);

/** Who the demo is in the contexts of its calls. */
const DEMO_USER = "demo-user";

type NextStateOptions = { service: string; entityId: string; current: string };

/** The state a service call leaves: toggled, a timestamp for buttons and scenes, or by service. */
function nextState({ service, entityId, current }: NextStateOptions): string | undefined {
  if (service === "toggle") return current === "on" ? STATE_OFF : "on";
  if (service === "press" || domainOf(entityId) === "scene") return now();
  return STATE_BY_SERVICE[service];
}

let callCount = 0;

function newCall(): HaContext {
  callCount += 1;
  return { id: `demo-call-${callCount}`, parent_id: null, user_id: DEMO_USER };
}

type CallOptions = { ha: FakeHaData; payload: Payload };

/**
 * `call_service`: the targets change their state like in HA; `scene.apply` sets each device. The
 * answer comes at once, after `automation.trigger` and a script's own service only when the run is
 * over.
 */
export function callService({ ha, payload }: CallOptions): unknown {
  if (payload.domain === "scene" && payload.service === "apply") return applyScene({ ha, payload });

  const service = String(payload.service);
  const answer: HaServiceAnswer & { context: HaContext } = { context: newCall() };
  if (payload.domain === "script" && !SCRIPT_SERVICES.has(service)) {
    const entityId = scriptWithKey({ ha, key: service });
    return startDemoRun({ ha, entityId, call: answer.context }).then(() => answer);
  }

  if (service === RELOAD && (payload.domain === "automation" || payload.domain === "script")) {
    const { id } = (payload.service_data ?? {}) as { id?: string };
    reloadFlows({ ha, kind: payload.domain, ...(id === undefined ? {} : { uniqueId: id }) });
    return answer;
  }

  const target = (payload.target ?? {}) as { entity_id?: string | string[] };
  const entityIds = [target.entity_id ?? []].flat();
  if (service === "trigger") {
    const runs = entityIds.map((entityId) => startDemoRun({ ha, entityId, call: answer.context }));
    return Promise.all(runs).then(() => answer);
  }

  if (payload.domain === SCHEDULE_TYPE && service === GET_SCHEDULE) {
    return { ...answer, response: scheduleWeeks({ ha, entityIds }) };
  }

  if (isHelperValueDomain(payload.domain)) {
    const data = (payload.service_data ?? {}) as Payload;
    for (const entityId of entityIds) callHelperService({ ha, entityId, service, data });
    return answer;
  }

  for (const entityId of entityIds) switchEntity({ ha, entityId, service, call: answer.context });
  return answer;
}

function scriptWithKey({ ha, key }: { ha: FakeHaData; key: string }): string {
  const entry = [...ha.registry.values()].find(
    (item) => item.platform === "script" && item.unique_id === key,
  );
  // Like HA: the script's own service is there once the script is set up
  if (!entry || !isSetUp({ ha, entityId: entry.entity_id })) {
    throw new HaCommandError(ERROR_CODE.notFound, `Action script.${key} not found`);
  }

  return entry.entity_id;
}

function switchEntity({
  ha,
  entityId,
  service,
  call,
}: {
  ha: FakeHaData;
  entityId: string;
  service: string;
  call: HaContext;
}): void {
  const state = ha.states.get(entityId);
  // Like HA: nothing happens to what is not loaded (disabled, or enabled and waiting for the reload)
  if (!state || ha.notSetUp.has(entityId)) return;
  // A "Schalter als …" entity switches its switch, like in HA
  if (callSwitchAs({ ha, entityId, service })) return;

  const next = nextState({ service, entityId, current: state.state });
  // A script is "on" while it runs: switching it on starts a run
  if (next === "on" && domainOf(entityId) === "script") {
    void startDemoRun({ ha, entityId, call });
    return;
  }
  if (!next) return;

  if (next === STATE_OFF) stopDemoRuns({ ha, entityId });
  setState({ ha, entityId, value: next });
  if (domainOf(entityId) === "switch") mirrorSwitchAs({ ha, switchId: entityId });
}
