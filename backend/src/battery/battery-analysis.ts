import { CATEGORY_SCOPE } from "../categories/categories.constants";
import type { DependencyIndex } from "../dependencies/dependency-analysis";
import type { Entry } from "../entries/entry.model";
import { createDeviceContext } from "../ha/device-context";
import type {
  HaArea,
  HaCategory,
  HaDevice,
  HaEntityRegistryEntry,
  HaLabel,
  HaState,
} from "../ha/ha.types";
import {
  ACTOR_DOMAINS,
  BATTERY_NOTES_PLATFORM,
  BATTERY_NOTES_TYPE_SUFFIX,
  HOUR_MS,
  MOBILE_APP_PLATFORM,
  NOT_REPORTED_STATES,
} from "./battery.constants";
import { cleanBatteryType } from "./battery-settings";
import {
  BATTERY_RULE_FIELD,
  DEVICE_TYPE,
  type BatteryCounts,
  type BatteryDevice,
  type BatteryKind,
  type BatteryRule,
  type BatterySettings,
  type BatteryUser,
  type DeviceType,
} from "./battery.model";

export type BatteryInput = {
  states: HaState[];
  registry: HaEntityRegistryEntry[];
  devices: HaDevice[];
  areas: HaArea[];
  labels: HaLabel[];
  /** Categories of HomeAce Studio's own scope for entities: the folder names. */
  entityCategories: HaCategory[];
  entries: Entry[];
  dependencies: DependencyIndex;
  settings: BatterySettings;
  now: number;
  /** HomeAce's own battery notification: it names every device, so it is no "user" of them. */
  ownFlowIds?: string[];
};

const BATTERY_CLASS = "battery";
const domainOf = (entityId: string): string => entityId.split(".")[0] ?? "";

/** Device classes of binary sensors and sensors, in the order they decide the type. */
const SENSOR_TYPES: [string[], DeviceType][] = [
  [["moisture"], DEVICE_TYPE.water],
  [["smoke", "gas", "carbon_monoxide"], DEVICE_TYPE.smoke],
  [["window"], DEVICE_TYPE.window],
  [["door", "garage_door", "opening"], DEVICE_TYPE.door],
  [["motion", "occupancy", "presence"], DEVICE_TYPE.motion],
  [["temperature", "humidity"], DEVICE_TYPE.climateSensor],
];
/** Domains that decide the type of an actor, in this order. */
const ACTOR_TYPES: [string, DeviceType][] = [
  ["climate", DEVICE_TYPE.thermostat],
  ["lock", DEVICE_TYPE.lock],
  ["cover", DEVICE_TYPE.cover],
  ["valve", DEVICE_TYPE.valve],
  ["light", DEVICE_TYPE.light],
  ["switch", DEVICE_TYPE.switch],
];

type DeviceEntities = { registry: HaEntityRegistryEntry[]; states: HaState[] };

function deviceTypeOf({ registry, states }: DeviceEntities): DeviceType {
  const domains = new Set(registry.map((entry) => domainOf(entry.entity_id)));
  for (const [domain, type] of ACTOR_TYPES) if (domains.has(domain)) return type;

  const classes = new Set(
    states
      .map((state) => state.attributes.device_class)
      .filter((value): value is string => typeof value === "string" && value !== BATTERY_CLASS),
  );
  for (const [names, type] of SENSOR_TYPES) {
    if (names.some((name) => classes.has(name))) return type;
  }
  // Remotes and wall buttons report presses as event entities
  if (domains.has("event")) return DEVICE_TYPE.button;
  return DEVICE_TYPE.other;
}

function kindOf({ registry }: DeviceEntities): BatteryKind {
  return registry.some((entry) => ACTOR_DOMAINS.has(domainOf(entry.entity_id)))
    ? "actor"
    : "sensor";
}

/** The newest report of any entity of the device; "unavailable" is no report of its own. */
function lastReportOf(states: HaState[]): number | null {
  const times = states
    .filter((state) => !NOT_REPORTED_STATES.has(state.state))
    .map((state) =>
      Date.parse(state.last_reported ?? state.last_updated ?? state.last_changed ?? ""),
    )
    .filter((time) => Number.isFinite(time));

  return times.length ? Math.max(...times) : null;
}

/** Since when every entity has been unavailable or unknown; null while one of them has a value. */
function unavailableSinceOf(states: HaState[]): number | null {
  if (!states.length || states.some((state) => !NOT_REPORTED_STATES.has(state.state))) return null;
  const times = states
    .map((state) => Date.parse(state.last_changed ?? state.last_updated ?? ""))
    .filter((time) => Number.isFinite(time));

  return times.length ? Math.max(...times) : null;
}

/** The battery sensor of a device: a percentage first, a "low" sensor only when there is none. */
function batteryStateOf(states: HaState[]): HaState | null {
  const battery = states.filter((state) => state.attributes.device_class === BATTERY_CLASS);
  return (
    battery.find((state) => domainOf(state.entity_id) === "sensor") ??
    battery.find((state) => domainOf(state.entity_id) === "binary_sensor") ??
    null
  );
}

function percentOf(state: HaState): number | null {
  if (domainOf(state.entity_id) !== "sensor") return null;
  const value = Number.parseFloat(state.state);
  return Number.isFinite(value) ? Math.round(Math.min(100, Math.max(0, value))) : null;
}

function reportsLowOf(state: HaState): boolean | null {
  if (domainOf(state.entity_id) !== "binary_sensor") return null;
  if (state.state === "on") return true;
  return state.state === "off" ? false : null;
}

type RuleSubject = {
  labelIds: Set<string>;
  deviceType: DeviceType;
  areaId: string | null;
  name: string;
};

function matches(rule: BatteryRule, subject: RuleSubject): boolean {
  switch (rule.field) {
    case BATTERY_RULE_FIELD.label:
      return subject.labelIds.has(rule.value);
    case BATTERY_RULE_FIELD.deviceType:
      return subject.deviceType === rule.value;
    case BATTERY_RULE_FIELD.area:
      return subject.areaId === rule.value;
    case BATTERY_RULE_FIELD.name:
      return subject.name.toLowerCase().includes(rule.value.toLowerCase());
  }
}

/** The type the user entered wins; else Battery Notes' sensor, when that integration is installed. */
function batteryTypeOf({
  deviceId,
  settings,
  registry,
  stateById,
}: {
  deviceId: string;
  settings: BatterySettings;
  registry: HaEntityRegistryEntry[];
  stateById: Map<string, HaState>;
}): BatteryDevice["batteryType"] {
  const own = settings.types[deviceId];
  if (own) return { text: own, source: "own" };

  const notes = registry.find(
    (entry) =>
      entry.platform === BATTERY_NOTES_PLATFORM &&
      entry.entity_id.endsWith(BATTERY_NOTES_TYPE_SUFFIX),
  );
  const state = notes ? stateById.get(notes.entity_id) : undefined;
  if (!state || NOT_REPORTED_STATES.has(state.state)) return null;

  const text = cleanBatteryType(state.state);
  return text ? { text, source: "batteryNotes" } : null;
}

function usersOf({
  entityIds,
  dependencies,
  entryById,
  ownFlowIds,
}: {
  entityIds: Set<string>;
  dependencies: BatteryInput["dependencies"];
  entryById: Map<string, Entry>;
  ownFlowIds: Set<string>;
}): BatteryUser[] {
  const users: BatteryUser[] = [];
  for (const [userId, refs] of dependencies) {
    const entry = entryById.get(userId);
    if (!entry || ownFlowIds.has(userId)) continue;
    if (![...refs.keys()].some((id) => entityIds.has(id))) continue;
    users.push({ entityId: entry.entityId, name: entry.name, kind: entry.kind });
  }
  return users.sort((first, second) => first.name.localeCompare(second.name));
}

/**
 * Every device with a battery sensor, ready for the battery view: level, last report, whether it is
 * weak or silent (by the first matching rule), its battery type and who uses it. Pure: all data
 * comes in, nothing is read or written.
 */
export function analyzeBatteries(input: BatteryInput): BatteryDevice[] {
  const { settings, now } = input;
  const context = createDeviceContext(input.devices);
  const deviceById = new Map(input.devices.map((device) => [device.id, device]));
  const stateById = new Map(input.states.map((state) => [state.entity_id, state]));
  const areaName = new Map(input.areas.map((area) => [area.area_id, area.name]));
  const labelName = new Map(input.labels.map((label) => [label.label_id, label.name]));
  const folderName = new Map(input.entityCategories.map((cat) => [cat.category_id, cat.name]));
  const entryById = new Map(input.entries.map((entry) => [entry.entityId, entry]));
  const ownFlowIds = new Set(input.ownFlowIds ?? []);

  const byDevice = new Map<string, DeviceEntities>();
  for (const entry of input.registry) {
    if (!entry.device_id || entry.disabled_by) continue;
    const bucket = byDevice.get(entry.device_id) ?? { registry: [], states: [] };
    bucket.registry.push(entry);
    const state = stateById.get(entry.entity_id);
    if (state) bucket.states.push(state);
    byDevice.set(entry.device_id, bucket);
  }

  const result: BatteryDevice[] = [];
  for (const [deviceId, entities] of byDevice) {
    const device = deviceById.get(deviceId);
    const battery = batteryStateOf(entities.states);
    if (!device || device.entry_type === "service" || !battery) continue;

    const areaId = context.areaIdOf(device);
    const deviceType = deviceTypeOf(entities);
    const name = context.nameOf(device) ?? battery.attributes.friendly_name ?? deviceId;
    const labelIds = new Set([
      ...(device.labels ?? []),
      ...entities.registry.flatMap((entry) => entry.labels),
    ]);
    const subject = { labelIds, deviceType, areaId, name };
    const rule = settings.rules.find((candidate) => matches(candidate, subject)) ?? null;
    const silentAfterHours = rule?.hours ?? settings.restHours;
    const lastReport = lastReportOf(entities.states);
    const unavailableSince = unavailableSinceOf(entities.states);
    const isSilent = lastReport === null || now - lastReport >= silentAfterHours * HOUR_MS;
    const isPhone = entities.registry.some(
      (entry) => entry.entity_id === battery.entity_id && entry.platform === MOBILE_APP_PLATFORM,
    );
    const percent = percentOf(battery);
    const reportsLow = reportsLowOf(battery);
    // Its folder: a regular entity of the device first, a diagnostic one (the battery) only else
    const sorted = [...entities.registry].sort(
      (first, second) => Number(!!first.entity_category) - Number(!!second.entity_category),
    );
    const folderId = sorted
      .map((entry) => entry.categories[CATEGORY_SCOPE.entities])
      .find((id): id is string => typeof id === "string");

    result.push({
      deviceId,
      name,
      areaId,
      areaName: areaId ? (areaName.get(areaId) ?? null) : null,
      categoryPath: folderId ? (folderName.get(folderId) ?? null) : null,
      manufacturer: device.manufacturer ?? null,
      model: device.model ?? null,
      kind: kindOf(entities),
      deviceType,
      labels: [...labelIds].map((id) => labelName.get(id) ?? id).sort(),
      batteryEntityId: battery.entity_id,
      entityIds: entities.registry.map((entry) => entry.entity_id).sort(),
      percent,
      reportsLow,
      lastReportedAt: lastReport === null ? null : new Date(lastReport).toISOString(),
      unavailableSince: unavailableSince === null ? null : new Date(unavailableSince).toISOString(),
      silentAfterHours,
      silentRule: rule,
      isSilent,
      isWeak: (percent !== null && percent < settings.lowPercent) || reportsLow === true,
      batteryType: batteryTypeOf({
        deviceId,
        settings,
        registry: entities.registry,
        stateById,
      }),
      usedBy: usersOf({
        entityIds: new Set(entities.registry.map((entry) => entry.entity_id)),
        dependencies: input.dependencies,
        entryById,
        ownFlowIds,
      }),
      isPhone,
      isWatched: settings.watch[deviceId] ?? !isPhone,
    });
  }

  return result.sort((first, second) => first.name.localeCompare(second.name));
}

/** The numbers on the filters and on the check-up; devices not watched only count as such. */
export function countBatteries(all: BatteryDevice[]): BatteryCounts {
  const needsCare = (device: BatteryDevice): boolean => device.isWeak || device.isSilent;
  const devices = all.filter((device) => device.isWatched);

  return {
    all: devices.length,
    unwatched: all.length - devices.length,
    weak: devices.filter((device) => device.isWeak && !device.isSilent).length,
    silent: devices.filter((device) => device.isSilent).length,
    needsCare: devices.filter(needsCare).length,
    inFlows: devices.filter((device) => needsCare(device) && device.usedBy.length > 0).length,
  };
}
