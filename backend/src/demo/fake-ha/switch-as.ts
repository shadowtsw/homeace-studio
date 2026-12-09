import { HaRestError } from "../../ha/ha-rest.service";
import { HA_REST_PATH } from "../../ha/ha.constants";
import { emit, setState, type FakeHaData } from "./data";
import { requireRoom } from "./limits";
import { addEntity, freeEntityId, removeEntity } from "./registry";
import { domainOf, HTTP_BAD_REQUEST, slugify, text, type Payload } from "./shared";

/** The integration behind "Schalter als …" (HA's "Change device type of a switch"). */
export const SWITCH_AS_DOMAIN = "switch_as_x";

/** HA 2026.12's `TARGET_DOMAIN_OPTIONS`, in HA's order. */
const TARGET_DOMAINS = ["cover", "fan", "light", "lock", "siren", "valve"];
const ULID_LENGTH = 26;
const FLOW_ID_PREFIX = "01DEMOSWFLOW";
const ENTRY_ID_PREFIX = "01DEMOSWITCHAS";
const ON = "on";
const OFF = "off";
const UNAVAILABLE = "unavailable";

const invalid = (field: string): HaRestError =>
  new HaRestError(HTTP_BAD_REQUEST, "Schema validation failed", { [field]: "invalid" });

/** Open dialogs of `switch_as_x`; kept with the group dialogs, so the same limit counts them. */
function isOwnFlow(ha: FakeHaData, flowId: string): boolean {
  return ha.groupFlows.get(flowId)?.kind === SWITCH_AS_DOMAIN;
}

function idOf(ha: FakeHaData, prefix: string): string {
  return prefix + String(ha.nextId++).padStart(ULID_LENGTH - prefix.length, "0");
}

/** HA's one form: the switch, "Zustand umkehren", the new type. */
function formOf(flowId: string): Payload {
  return {
    type: "form",
    flow_id: flowId,
    handler: SWITCH_AS_DOMAIN,
    step_id: "user",
    data_schema: [
      { name: "entity_id", required: true, selector: { entity: { domain: "switch" } } },
      { name: "invert", optional: true, default: false, selector: { boolean: {} } },
      {
        name: "target_domain",
        required: true,
        selector: { select: { options: TARGET_DOMAINS, translation_key: "target_domain" } },
      },
    ],
    errors: null,
    description_placeholders: null,
    last_step: null,
  };
}

/** The link HA keeps in the new entity's registry options. */
function linkOf(ha: FakeHaData, entityId: string): { switchId: string; invert: boolean } | null {
  const own = ha.registry.get(entityId)?.options?.[SWITCH_AS_DOMAIN];
  if (!own || typeof own.entity_id !== "string") return null;

  return { switchId: own.entity_id, invert: own.invert === true };
}

/** The new entity's state from the switch's, like HA's wrappers (cover, lock, valve can invert). */
function wrappedState({
  kind,
  switchState,
  invert,
}: {
  kind: string;
  switchState: string;
  invert: boolean;
}): string {
  if (switchState !== ON && switchState !== OFF) return UNAVAILABLE;

  const isOn = switchState === ON;
  if (kind === "cover" || kind === "valve") return isOn !== invert ? "open" : "closed";
  if (kind === "lock") return isOn === invert ? "locked" : "unlocked";
  return switchState;
}

/** Whether a POST belongs to a dialog of `switch_as_x` (a new one, or a step of an open one). */
export function isSwitchAsRequest({
  ha,
  path,
  body,
}: {
  ha: FakeHaData;
  path: string;
  body: Payload;
}): boolean {
  if (path === HA_REST_PATH.configEntryFlow) return body.handler === SWITCH_AS_DOMAIN;
  if (!path.startsWith(HA_REST_PATH.configEntryFlow + "/")) return false;

  return isOwnFlow(ha, path.slice(HA_REST_PATH.configEntryFlow.length + 1));
}

/**
 * `POST config/config_entries/flow` for `switch_as_x`: the form, then the new entry. Like HA it hides
 * the switch (unless hidden already), names the new entity after it, takes its device and keeps the
 * link in the registry options.
 */
export function postSwitchAsFlow({
  ha,
  path,
  body,
}: {
  ha: FakeHaData;
  path: string;
  body: Payload;
}): Payload {
  if (path === HA_REST_PATH.configEntryFlow) {
    requireRoom({ ha, kind: "openGroupDialogs" });
    const flowId = idOf(ha, FLOW_ID_PREFIX);
    ha.groupFlows.set(flowId, { mode: "create", kind: SWITCH_AS_DOMAIN });
    return formOf(flowId);
  }

  const flowId = path.slice(HA_REST_PATH.configEntryFlow.length + 1);
  const switchId = text(body.entity_id);
  const kind = text(body.target_domain);
  const invert = body.invert ?? false;
  const wrapped = ha.registry.get(switchId);

  if (domainOf(switchId) !== "switch" || !ha.states.has(switchId)) throw invalid("entity_id");
  if (!TARGET_DOMAINS.includes(kind)) throw invalid("target_domain");
  if (typeof invert !== "boolean") throw invalid("invert");

  requireRoom({ ha, kind: "entries" });
  const name =
    wrapped?.name ??
    wrapped?.original_name ??
    text(ha.states.get(switchId)?.attributes.friendly_name);
  const entryId = idOf(ha, ENTRY_ID_PREFIX);
  const entityId = freeEntityId({ ha, domain: kind, objectId: slugify(name) || "switch" });
  const device = wrapped?.device_id ? ha.devices.get(wrapped.device_id) : undefined;

  ha.groupFlows.delete(flowId);
  ha.configEntries.push({ entry_id: entryId, domain: SWITCH_AS_DOMAIN, title: name });
  if (wrapped && wrapped.hidden_by === null) {
    wrapped.hidden_by = "integration";
    emit({
      ha,
      eventType: "entity_registry_updated",
      data: { action: "update", entity_id: switchId, changes: { hidden_by: "integration" } },
    });
  }
  addEntity({
    ha,
    entity: {
      entityId,
      name,
      state: wrappedState({ kind, switchState: ha.states.get(switchId)?.state ?? "", invert }),
      platform: SWITCH_AS_DOMAIN,
      uniqueId: entryId,
      configEntryId: entryId,
      ...(device?.name ? { device: device.name } : {}),
    },
  });
  const created = ha.registry.get(entityId);
  if (created) {
    created.options = { [SWITCH_AS_DOMAIN]: { entity_id: switchId, invert } };
    created.device_id = wrapped?.device_id ?? null;
    created.area_id = wrapped?.area_id ?? null;
  }
  emit({
    ha,
    eventType: "entity_registry_updated",
    data: { action: "create", entity_id: entityId },
  });

  return {
    type: "create_entry",
    flow_id: flowId,
    handler: SWITCH_AS_DOMAIN,
    title: name,
    description: null,
    result: { entry_id: entryId, domain: SWITCH_AS_DOMAIN, title: name },
  };
}

/**
 * Closes a dialog of `switch_as_x`, or deletes one of its entries: like HA's `async_remove_entry` the
 * switch is shown again when the integration hid it. False for anything else.
 */
export function deleteSwitchAsPath({ ha, path }: { ha: FakeHaData; path: string }): boolean {
  const flowBase = HA_REST_PATH.configEntryFlow + "/";
  if (path.startsWith(flowBase)) {
    const flowId = path.slice(flowBase.length);
    if (!isOwnFlow(ha, flowId)) return false;
    ha.groupFlows.delete(flowId);
    return true;
  }

  const entryBase = HA_REST_PATH.configEntry + "/";
  if (!path.startsWith(entryBase)) return false;
  const entryId = path.slice(entryBase.length);
  const index = ha.configEntries.findIndex(
    (item) => item.entry_id === entryId && item.domain === SWITCH_AS_DOMAIN,
  );
  if (index < 0) return false;

  const entities = [...ha.registry.values()].filter((item) => item.config_entry_id === entryId);
  ha.configEntries.splice(index, 1);
  for (const entity of entities) {
    const switchId = linkOf(ha, entity.entity_id)?.switchId;
    removeEntity({ ha, entityId: entity.entity_id });
    const wrapped = switchId ? ha.registry.get(switchId) : undefined;
    if (wrapped?.hidden_by !== "integration") continue;

    wrapped.hidden_by = null;
    emit({
      ha,
      eventType: "entity_registry_updated",
      data: { action: "update", entity_id: wrapped.entity_id, changes: { hidden_by: null } },
    });
  }
  return true;
}

/** What a service on the new entity does to the switch; undefined for one it does not forward. */
function switchServiceOf({
  service,
  current,
  invert,
}: {
  service: string;
  current: string;
  invert: boolean;
}): string | undefined {
  const opens = ["turn_on", "open_cover", "open_valve", "unlock"];
  const closes = ["turn_off", "close_cover", "close_valve", "lock"];
  if (service === "toggle") return current === ON ? OFF : ON;
  if (opens.includes(service)) return invert && service !== "turn_on" ? OFF : ON;
  if (closes.includes(service)) return invert && service !== "turn_off" ? ON : OFF;
  return undefined;
}

/**
 * A service called on a "Schalter als …" entity switches its switch, like HA; the entity follows
 * through {@link mirrorSwitchAs}. False when the entity is no such helper.
 */
export function callSwitchAs({
  ha,
  entityId,
  service,
}: {
  ha: FakeHaData;
  entityId: string;
  service: string;
}): boolean {
  const link = linkOf(ha, entityId);
  if (!link) return false;

  const current = ha.states.get(link.switchId)?.state ?? "";
  const next = switchServiceOf({ service, current, invert: link.invert });
  if (next) {
    setState({ ha, entityId: link.switchId, value: next });
    mirrorSwitchAs({ ha, switchId: link.switchId });
  }
  return true;
}

/** After a switch changed: every "Schalter als …" entity of it shows its new state. */
export function mirrorSwitchAs({ ha, switchId }: { ha: FakeHaData; switchId: string }): void {
  const switchState = ha.states.get(switchId)?.state ?? "";

  for (const entry of ha.registry.values()) {
    const link = linkOf(ha, entry.entity_id);
    if (link?.switchId !== switchId) continue;

    setState({
      ha,
      entityId: entry.entity_id,
      value: wrappedState({ kind: domainOf(entry.entity_id), switchState, invert: link.invert }),
    });
  }
}
