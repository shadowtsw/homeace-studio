import type { HomeFacts } from "../core/blueprints/form/formModel";
import type { DeviceFacts, EntityFacts } from "../core/blueprints/import/selectors";
import { groupClassesOf } from "../groups/group-classes";
import { createDeviceContext } from "../ha/device-context";
import type {
  HaArea,
  HaConfigEntry,
  HaDevice,
  HaEntityRegistryEntry,
  HaState,
} from "../ha/ha.types";

/** One device as a blueprint's device field offers it (0.17). */
export type DeviceOption = {
  deviceId: string;
  /** The name to show; a child device carries its parent's name in front. */
  name: string;
  manufacturer: string | null;
  model: string | null;
  modelId: string | null;
  /** The integrations of its entities and of their config entries, sorted. */
  integrations: string[];
  /** Its own area, else its parent's. */
  areaId: string | null;
  areaName: string | null;
};

export type HomeSources = {
  states: HaState[];
  registry: HaEntityRegistryEntry[];
  devices: HaDevice[];
  areas: HaArea[];
  /**
   * All config entries (`config_entries/get` without a domain). A device's integrations come from
   * its entities and their entries, not from the device's own `config_entries` (HA drops those).
   */
  configEntries: HaConfigEntry[];
};

/**
 * The home as the blueprint form checks values against it (core `buildForm`): every entity HA knows,
 * by state or registry entry, and every device with its integrations.
 */
export function toHomeFacts(sources: HomeSources): HomeFacts {
  const deviceContext = createDeviceContext(sources.devices);
  const devices = new Map(sources.devices.map((device) => [device.id, device]));
  const states = new Map(sources.states.map((state) => [state.entity_id, state]));
  const registry = new Map(sources.registry.map((entry) => [entry.entity_id, entry]));
  const entityIds = new Set([...states.keys(), ...registry.keys()]);
  // The same function as the entity list of the fill list: both sides give the same answer
  const groupClasses = groupClassesOf({ states: sources.states, registry: sources.registry });

  const entities = [...entityIds].map((entityId): EntityFacts => {
    const entry = registry.get(entityId);
    const device = entry?.device_id ? devices.get(entry.device_id) : undefined;
    const deviceClass = states.get(entityId)?.attributes.device_class;
    const memberClasses = groupClasses.get(entityId);
    return {
      entityId,
      deviceClass: typeof deviceClass === "string" ? deviceClass : null,
      integration: entry?.platform ?? null,
      deviceId: device?.id ?? null,
      areaId: entry?.area_id ?? (device ? deviceContext.areaIdOf(device) : null),
      ...(memberClasses !== undefined ? { memberClasses } : {}),
    };
  });

  const integrations = integrationsByDevice(sources);
  const devicesFacts = sources.devices.map((device): DeviceFacts => ({
    id: device.id,
    manufacturer: device.manufacturer ?? null,
    model: device.model ?? null,
    modelId: device.model_id ?? null,
    integrations: integrations.get(device.id) ?? [],
    entities: entities.filter((entity) => entity.deviceId === device.id),
    areaId: deviceContext.areaIdOf(device),
  }));

  return {
    entities,
    devices: devicesFacts,
    areaIds: sources.areas.map((area) => area.area_id),
  };
}

/** Every device, sorted by name, for the device field of a blueprint form. */
export function toDeviceOptions(sources: HomeSources): DeviceOption[] {
  const deviceContext = createDeviceContext(sources.devices);
  const areaNames = new Map(sources.areas.map((area) => [area.area_id, area.name]));
  const integrations = integrationsByDevice(sources);

  return sources.devices
    .map((device): DeviceOption => {
      const areaId = deviceContext.areaIdOf(device);
      return {
        deviceId: device.id,
        name: deviceContext.nameOf(device) ?? device.id,
        manufacturer: device.manufacturer ?? null,
        model: device.model ?? null,
        modelId: device.model_id ?? null,
        integrations: integrations.get(device.id) ?? [],
        areaId,
        areaName: areaId ? (areaNames.get(areaId) ?? null) : null,
      };
    })
    .sort((first, second) =>
      first.name.localeCompare(second.name, undefined, { sensitivity: "base" }),
    );
}

function integrationsByDevice(sources: HomeSources): Map<string, string[]> {
  const entryDomains = new Map(
    sources.configEntries.map((entry) => [entry.entry_id, entry.domain]),
  );
  const found = new Map<string, Set<string>>();

  for (const entry of sources.registry) {
    if (!entry.device_id) continue;
    const set = found.get(entry.device_id) ?? new Set<string>();
    set.add(entry.platform);
    const domain = entry.config_entry_id ? entryDomains.get(entry.config_entry_id) : undefined;
    if (domain) set.add(domain);
    found.set(entry.device_id, set);
  }

  return new Map([...found].map(([deviceId, set]) => [deviceId, [...set].sort()]));
}
