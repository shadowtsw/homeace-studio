import { HaCommandError } from "../../ha/ha-command.error";
import { emit, type FakeHaData } from "./data";
import { loadError, showLoaded } from "./loading";
import { domainOf, ERROR_CODE, type FlowKind } from "./shared";

/**
 * Enabled, disabled and set up, like the real HA (measured on HA 2026.12.3, Funde 109 to 112):
 *
 * - A disabled entity is not loaded: no state, and for an automation or script no config either
 *   (`automation/config` / `script/config` answer "not found"; the file still has it).
 * - An automation or script that is enabled again is only set up when HA reloads: until then it is
 *   "unavailable" with the attribute `restored`, hands out no config and does not run.
 * - `automation.reload` with `id` sets up that one, without it all of them; `script.reload` all
 *   scripts (it refuses `id`); saving a config reloads the same way.
 */

const UNAVAILABLE = "unavailable";
const FLOW_KINDS: readonly string[] = ["automation", "script"];

/** Whether HA has an automation or script loaded: it hands out its config and can run it. */
export function isSetUp({ ha, entityId }: { ha: FakeHaData; entityId: string }): boolean {
  return !ha.registry.get(entityId)?.disabled_by && !ha.notSetUp.has(entityId);
}

/** A disabled entity is not loaded: its state waits in `unloaded` until it is enabled again. */
export function setLoaded({
  ha,
  entityId,
  isLoaded,
}: {
  ha: FakeHaData;
  entityId: string;
  isLoaded: boolean;
}): void {
  if (isLoaded) {
    const kept = ha.unloaded.get(entityId);
    if (!kept) return;
    ha.unloaded.delete(entityId);
    // An automation or script waits for the reload
    const waits = FLOW_KINDS.includes(domainOf(entityId));
    if (waits) {
      ha.notSetUp.add(entityId);
      ha.stoodStill.set(entityId, kept.state);
    }
    const state = waits
      ? { ...kept, state: UNAVAILABLE, attributes: { ...kept.attributes, restored: true } }
      : kept;
    ha.states.set(entityId, state);
    emit({
      ha,
      eventType: "state_changed",
      data: { entity_id: entityId, old_state: null, new_state: state },
    });
    return;
  }

  const state = ha.states.get(entityId);
  if (!state) return;
  // Disabled again before HA reloaded: it keeps the state it had before
  const wasWaiting = ha.notSetUp.delete(entityId);
  ha.unloaded.set(
    entityId,
    wasWaiting ? { ...withoutRestored(state), state: ha.stoodStill.get(entityId) ?? "off" } : state,
  );
  ha.states.delete(entityId);
  emit({
    ha,
    eventType: "state_changed",
    data: { entity_id: entityId, old_state: state, new_state: null },
  });
}

/**
 * `automation.reload` / `script.reload`, and what HA does after a config was saved: sets up what
 * was enabled since the last load. Runs in progress go on (measured).
 *
 * @throws HaCommandError like HA when `script.reload` gets an `id`.
 */
export function reloadFlows({
  ha,
  kind,
  uniqueId,
}: {
  ha: FakeHaData;
  kind: FlowKind;
  uniqueId?: string;
}): void {
  if (kind === "script" && uniqueId !== undefined) {
    throw new HaCommandError(ERROR_CODE.invalid, "extra keys not allowed @ data['id']");
  }
  // Like HA: every service call is an event, and who keeps what the files hold listens to this one
  emit({
    ha,
    eventType: "call_service",
    data: { domain: kind, service: "reload", service_data: uniqueId ? { id: uniqueId } : {} },
  });

  for (const entityId of [...ha.notSetUp]) {
    const entry = ha.registry.get(entityId);
    const isMeant = entry?.platform === kind && (!uniqueId || entry.unique_id === uniqueId);
    if (!entry || !isMeant) continue;

    ha.notSetUp.delete(entityId);
    const state = ha.states.get(entityId);
    if (state) ha.states.set(entityId, withoutRestored(state));
    const config = ha.flowConfigs.get(kind)?.get(entry.unique_id);
    const isPlain = config !== undefined && config.use_blueprint === undefined;
    const isLoaded = !isPlain || loadError({ ha, config }) === null;
    showLoaded({ ha, kind, entityId, isLoaded });
  }
}

function withoutRestored<T extends { attributes: Record<string, unknown> }>(state: T): T {
  const attributes = { ...state.attributes };
  delete attributes.restored;

  return { ...state, attributes };
}
