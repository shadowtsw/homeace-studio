import { CATEGORY_SCOPE } from "../../categories/categories.constants";
import { HaCommandError } from "../../ha/ha-command.error";
import type { HaDevice, HaEntitiesEvent, HaEntityRegistryEntry } from "../../ha/ha.types";
import type { DemoEntity } from "../demo-home";
import { deviceIdOf, registryIdOf } from "../demo-ids";
import { ensureCategory } from "./categories";
import { emit, removeRegistryEntry, takeDeletedName, type FakeHaData } from "./data";
import { applyScheduleState, checkedScheduleItem } from "./schedules";
import {
  domainOf,
  ERROR_CODE,
  hoursAgo,
  now,
  scopeOf,
  text,
  type FlowKind,
  type Payload,
} from "./shared";

type EnsureDeviceOptions = {
  ha: FakeHaData;
  name: string;
  areaId: string | null;
  parentId?: string;
  info?: Pick<DemoEntity, "manufacturer" | "model">;
};

/** A child device (`parentId`) has no area of its own; HA then shows the parent's. */
function ensureDevice({ ha, name, areaId, parentId, info }: EnsureDeviceOptions): HaDevice {
  const existing = [...ha.devices.values()].find(
    (device) => device.name === name && (device.parent_device_id ?? undefined) === parentId,
  );

  if (existing) return existing;

  const parent = parentId ? (ha.devices.get(parentId)?.name ?? undefined) : undefined;
  const device: HaDevice = {
    // Fixed by name, so the device blocks of the demo flows can name it
    id: deviceIdOf({ name, parent }),
    name,
    name_by_user: null,
    area_id: areaId,
    manufacturer: info?.manufacturer ?? null,
    model: info?.model ?? null,
    ...(parentId ? { parent_device_id: parentId } : {}),
  };
  ha.devices.set(device.id, device);

  return device;
}

type EnsureEntityDeviceOptions = { ha: FakeHaData; entity: DemoEntity };

/** The parent device an entity's device hangs below, if it names one. */
function ensureParentDevice({ ha, entity }: EnsureEntityDeviceOptions): HaDevice | null {
  if (!entity.parentDevice) return null;

  return ensureDevice({ ha, name: entity.parentDevice, areaId: entity.areaId ?? null });
}

/** The entity's own device; below a parent it takes no area of its own. */
function ensureOwnDevice({
  ha,
  entity,
  parent,
}: EnsureEntityDeviceOptions & { parent: HaDevice | null }): HaDevice | null {
  if (!entity.device) return null;

  const areaId = parent ? null : (entity.areaId ?? null);
  return ensureDevice({ ha, name: entity.device, areaId, parentId: parent?.id, info: entity });
}

/** Adds an entity like HA: registry entry (not for state-only ones), state, folder, device, config. */
export function addEntity({ ha, entity }: { ha: FakeHaData; entity: DemoEntity }): void {
  const configEntryId = entity.configEntryId ?? null;
  // Plain entities (lights, sensors) keep their folder in HomeAce Studio's own scope.
  const scope = scopeOf({ entityId: entity.entityId, configEntryId }) ?? CATEGORY_SCOPE.entities;
  const categories: Partial<Record<string, string>> = {};

  if (scope && entity.category) {
    categories[scope] = ensureCategory({ ha, scope, name: entity.category }).category_id;
  }

  // Like HA: a device carries the area, its entities inherit it.
  const parent = ensureParentDevice({ ha, entity });
  const device = ensureOwnDevice({ ha, entity, parent });

  if (!entity.isStateOnly)
    ha.registry.set(entity.entityId, {
      id: registryIdOf(entity.entityId),
      entity_id: entity.entityId,
      unique_id: entity.uniqueId ?? entity.entityId,
      name: takeDeletedName({ ha, entity }),
      original_name: entity.name,
      icon: entity.icon ?? null,
      platform: entity.platform,
      config_entry_id: configEntryId,
      categories,
      labels: entity.labels ?? [],
      area_id: device ? null : (entity.areaId ?? null),
      device_id: device?.id ?? null,
      disabled_by: entity.isDisabled ? "user" : null,
      hidden_by: entity.isHidden ? "user" : null,
      entity_category: entity.entityCategory ?? null,
      // Like HA: the integration's device class (the state shows the chosen one)
      original_device_class:
        typeof entity.attributes?.device_class === "string" ? entity.attributes.device_class : null,
      device_class: null,
      options: {},
      created_at: ha.isSeeded ? Date.now() / 1000 : 0,
      // Like newer HA versions: null stands for the entity's own name.
      aliases: [null],
    });

  // Like HA: a new automation has never run
  const lastTriggered = ha.isSeeded ? null : hoursAgo(3);
  const automationAttributes =
    domainOf(entity.entityId) === "automation" ? { last_triggered: lastTriggered } : {};
  ha.states.set(entity.entityId, {
    entity_id: entity.entityId,
    state: entity.state,
    attributes: {
      friendly_name: ha.registry.get(entity.entityId)?.name ?? entity.name,
      ...automationAttributes,
      ...entity.attributes,
    },
    last_changed: entity.lastChanged ?? now(),
    last_updated: entity.lastReported ?? entity.lastChanged ?? now(),
    last_reported: entity.lastReported ?? entity.lastChanged ?? now(),
  });

  if (entity.scheduleWeek) {
    const item = checkedScheduleItem({ name: entity.name, ...entity.scheduleWeek });
    ha.helperItems.set(`schedule.${entity.uniqueId ?? entity.entityId}`, item);
    applyScheduleState({ ha, entityId: entity.entityId, item });
  }

  if (entity.config && domainOf(entity.entityId) === "scene") {
    ha.sceneConfigs.set(entity.uniqueId ?? entity.entityId, structuredClone(entity.config));
  } else if (entity.config) {
    const kind = domainOf(entity.entityId) as FlowKind;
    ha.flowConfigs.get(kind)?.set(entity.uniqueId ?? entity.entityId, entity.config);
  }
}

export function removeEntity({ ha, entityId }: { ha: FakeHaData; entityId: string }): void {
  const oldState = ha.states.get(entityId) ?? null;

  removeRegistryEntry({ ha, entityId });
  ha.states.delete(entityId);
  emit({
    ha,
    eventType: "entity_registry_updated",
    data: { action: "remove", entity_id: entityId },
  });
  emit({
    ha,
    eventType: "state_changed",
    data: { entity_id: entityId, old_state: oldState, new_state: null },
  });
}

export function freeEntityId({
  ha,
  domain,
  objectId,
}: {
  ha: FakeHaData;
  domain: string;
  objectId: string;
}): string {
  let candidate = `${domain}.${objectId}`;

  for (let suffix = 2; ha.states.has(candidate); suffix++) {
    candidate = `${domain}.${objectId}_${suffix}`;
  }

  return candidate;
}

export function requireEntity({
  ha,
  entityId,
}: {
  ha: FakeHaData;
  entityId: string;
}): HaEntityRegistryEntry {
  const entry = ha.registry.get(entityId);

  if (!entry) throw new HaCommandError(ERROR_CODE.notFound, "Entity not found");

  return entry;
}

/** Several entries at once, by entity ID; null for those without one, as HA answers. */
export function entriesOf({
  ha,
  entityIds,
}: {
  ha: FakeHaData;
  entityIds: unknown;
}): Record<string, HaEntityRegistryEntry | null> {
  const ids = Array.isArray(entityIds) ? entityIds.map(String) : [];

  return Object.fromEntries(ids.map((id) => [id, ha.registry.get(id) ?? null]));
}

/** The states of several entities, as `subscribe_entities` sends them; those it has not are left out. */
export function entitiesEvent({
  ha,
  entityIds,
}: {
  ha: FakeHaData;
  entityIds: unknown;
}): HaEntitiesEvent {
  const ids = Array.isArray(entityIds) ? entityIds.map(String) : [];
  const found = ids.flatMap((id) => ha.states.get(id) ?? []);

  return {
    a: Object.fromEntries(
      found.map(({ entity_id: id, state, attributes }) => [id, { s: state, a: attributes }]),
    ),
  };
}

function moveEntity({
  ha,
  entry,
  next,
}: {
  ha: FakeHaData;
  entry: HaEntityRegistryEntry;
  next: string;
}): void {
  if (ha.registry.has(next) || ha.states.has(next)) {
    throw new HaCommandError(ERROR_CODE.invalid, "Entity with this ID is already registered");
  }

  const previous = entry.entity_id;
  ha.registry.delete(previous);
  entry.entity_id = next;
  ha.registry.set(next, entry);

  const state = ha.states.get(previous);
  if (state) {
    ha.states.delete(previous);
    const moved = { ...state, entity_id: next };
    ha.states.set(next, moved);
    emit({
      ha,
      eventType: "state_changed",
      data: { entity_id: previous, old_state: state, new_state: null },
    });
    emit({
      ha,
      eventType: "state_changed",
      data: { entity_id: next, old_state: null, new_state: moved },
    });
  }
}

/** A disabled entity is not loaded: its state waits in `unloaded` until it is enabled again. */
function setLoaded({
  ha,
  entityId,
  isLoaded,
}: {
  ha: FakeHaData;
  entityId: string;
  isLoaded: boolean;
}): void {
  if (isLoaded) {
    const state = ha.unloaded.get(entityId);
    if (!state) return;
    ha.unloaded.delete(entityId);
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
  ha.unloaded.set(entityId, state);
  ha.states.delete(entityId);
  emit({
    ha,
    eventType: "state_changed",
    data: { entity_id: entityId, old_state: state, new_state: null },
  });
}

/** Like HA 2026.11+: the name decides whether an entity of a device may have an area of its own. */
function hasOwnName({
  ha,
  entry,
  name,
}: {
  ha: FakeHaData;
  entry: HaEntityRegistryEntry;
  name: string | null;
}): boolean {
  if (!entry.device_id) return true;
  if (name) return true;
  const device = ha.devices.get(entry.device_id);
  const deviceName = device?.name_by_user ?? device?.name ?? null;
  return Boolean(entry.original_name) && entry.original_name !== deviceName;
}

export function updateEntity({ ha, payload }: { ha: FakeHaData; payload: Payload }): {
  entity_entry: HaEntityRegistryEntry;
} {
  const entry = requireEntity({ ha, entityId: String(payload.entity_id) });
  const fields = [
    "name",
    "icon",
    "area_id",
    "labels",
    "aliases",
    "hidden_by",
    "device_class",
  ] as const;

  // Like HA 2026.11+: refused as a whole, nothing of the call is stored
  const nextName = payload.name === undefined ? entry.name : (payload.name as string | null);
  const nextArea =
    payload.area_id === undefined ? entry.area_id : (payload.area_id as string | null);
  if (nextArea && !hasOwnName({ ha, entry, name: nextName })) {
    throw new HaCommandError(
      ERROR_CODE.invalidInfo,
      "An entity without a name of its own cannot have an area of its own, set the area on its device instead",
    );
  }

  for (const field of fields) {
    if (payload[field] !== undefined) Object.assign(entry, { [field]: payload[field] });
  }

  // Like HA: a new entity ID moves registry entry and state; the unique_id stays.
  if (typeof payload.new_entity_id === "string" && payload.new_entity_id !== entry.entity_id) {
    moveEntity({ ha, entry, next: payload.new_entity_id });
  }

  // Like HA: the options of one domain are replaced as a whole
  if (
    typeof payload.options_domain === "string" &&
    payload.options &&
    typeof payload.options === "object"
  ) {
    entry.options = {
      ...entry.options,
      [payload.options_domain]: structuredClone(payload.options as Payload),
    };
    applyDisplay({ ha, entry });
  }

  // Like HA 2026.11+: "ok" while the device or integration is off, and nothing happens
  const isBlocked = entry.disabled_by === "device" || entry.disabled_by === "config_entry";
  // Like HA: a disabled entity is not loaded, so it has no state until it is enabled again.
  if (
    !isBlocked &&
    payload.disabled_by !== undefined &&
    payload.disabled_by !== entry.disabled_by
  ) {
    entry.disabled_by = payload.disabled_by as string | null;
    setLoaded({ ha, entityId: entry.entity_id, isLoaded: entry.disabled_by === null });
  }

  // HA merges the categories per scope; null removes a scope's category.
  if (payload.categories && typeof payload.categories === "object") {
    for (const [scope, id] of Object.entries(payload.categories as Payload)) {
      if (id === null) delete entry.categories[scope];
      else entry.categories[scope] = text(id);
    }
  }

  if (payload.name !== undefined) {
    const state = ha.states.get(entry.entity_id);
    const name = (payload.name as string | null) ?? entry.original_name ?? entry.entity_id;

    if (state) state.attributes.friendly_name = name;
  }

  emit({
    ha,
    eventType: "entity_registry_updated",
    data: { action: "update", entity_id: entry.entity_id },
  });

  return { entity_entry: structuredClone(entry) };
}

/** Factors from the base unit, for the units the demo offers (`DISPLAY_UNITS`). */
const UNIT_FACTORS: Record<string, number> = { W: 1, kW: 1000, Wh: 1, kWh: 1000, MWh: 1_000_000 };

/** The units a device class can be shown in, like `sensor/device_class_convertible_units`. */
export const DISPLAY_UNITS: Record<string, string[]> = {
  power: ["W", "kW"],
  energy: ["Wh", "kWh", "MWh"],
};

/** Like HA: a new unit converts the state; decimal places only change what HA shows. */
function applyDisplay({ ha, entry }: { ha: FakeHaData; entry: HaEntityRegistryEntry }): void {
  const state = ha.states.get(entry.entity_id);
  const domain = domainOf(entry.entity_id);
  const unit = entry.options?.[domain]?.unit_of_measurement;
  if (!state || typeof unit !== "string") return;

  const from = String(state.attributes.unit_of_measurement ?? "");
  const value = Number(state.state);
  const factorFrom = UNIT_FACTORS[from];
  const factorTo = UNIT_FACTORS[unit];
  if (factorFrom && factorTo && Number.isFinite(value)) {
    state.state = String((value * factorFrom) / factorTo);
  }
  state.attributes.unit_of_measurement = unit;
}

/** Like `config/device_registry/update`, area only (the only field HomeAce Studio writes). */
export function updateDevice({ ha, payload }: { ha: FakeHaData; payload: Payload }): HaDevice {
  const device = ha.devices.get(text(payload.device_id));
  if (!device) throw new HaCommandError(ERROR_CODE.notFound, "Device not found");
  if (payload.area_id !== undefined) device.area_id = (payload.area_id as string | null) ?? null;
  emit({
    ha,
    eventType: "device_registry_updated",
    data: { action: "update", device_id: device.id },
  });
  return structuredClone(device);
}
