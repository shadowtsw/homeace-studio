import type { HaArea, HaFloor, HaManifest } from "../ha/ha.types";
import type { DemoEntity } from "./demo-home";

/**
 * A bigger part of the demo home, all of it without folders, so the tool "Entitäten einsortieren"
 * has real work: rooms with and without matching folders, devices without an area, technical
 * entities, system entities, a few YAML ones and flows that are mostly sorted already.
 */

type Part = Omit<DemoEntity, "platform" | "state" | "entityId" | "name"> & {
  /** Name within the device; empty for the device's main entity. */
  name?: string;
  domain: string;
  state?: string;
  unit?: string;
  deviceClass?: string;
};

type DeviceSpec = {
  name: string;
  areaId?: string;
  platform: string;
  manufacturer: string;
  model: string;
  parts: Part[];
};

export const SORTING_FLOORS: HaFloor[] = [
  { floor_id: "basement_floor", name: "Basement", icon: null, level: -1 },
  { floor_id: "outdoors", name: "Outdoors", icon: null, level: null },
];

/** Floors of the areas the demo already has, so rules with {floor} have something to show. */
export const SORTING_AREA_FLOORS: Record<string, string> = {
  living_room: "ground_floor",
  hallway: "ground_floor",
  garage: "ground_floor",
  bathroom: "upstairs",
  terrace: "outdoors",
  garden: "outdoors",
};

const ROOMS = [
  { id: "kitchen", name: "Kitchen", floor: "ground_floor", window: true, heating: true },
  { id: "dining_room", name: "Dining room", floor: "ground_floor", window: true, heating: true },
  { id: "office", name: "Office", floor: "upstairs", window: true, heating: true },
  { id: "guest_room", name: "Guest room", floor: "upstairs", window: true, heating: true },
  { id: "kids_room", name: "Kids room", floor: "upstairs", window: true, heating: true },
  { id: "attic", name: "Attic", floor: "upstairs", window: false, heating: false },
  { id: "basement", name: "Basement", floor: "basement_floor", window: false, heating: false },
];

export const SORTING_AREAS: HaArea[] = ROOMS.map((room) => ({
  area_id: room.id,
  name: room.name,
  icon: null,
  floor_id: room.floor,
}));

export const SORTING_INTEGRATIONS: HaManifest[] = [
  { domain: "demo", name: "Demo" },
  { domain: "hue", name: "Philips Hue" },
  { domain: "mqtt", name: "MQTT" },
  { domain: "shelly", name: "Shelly" },
  { domain: "modbus", name: "Modbus" },
  { domain: "fritz", name: "AVM FRITZ!Box Tools" },
  { domain: "cast", name: "Google Cast" },
  { domain: "template", name: "Template" },
  { domain: "sun", name: "Sun" },
  { domain: "zone", name: "Zone" },
  { domain: "person", name: "Person" },
  { domain: "met", name: "Meteorologisk institutt (Met.no)" },
  { domain: "hassio", name: "Home Assistant Supervisor" },
  { domain: "hacs", name: "HACS" },
  { domain: "backup", name: "Backup" },
];

const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

/** Turns a device spec into entities the fake HA registers (device, area, manufacturer, model). */
function device(spec: DeviceSpec): DemoEntity[] {
  return spec.parts.map((part) => {
    const name = part.name ? `${spec.name} ${part.name}` : spec.name;

    return {
      entityId: `${part.domain}.${slug(name)}`,
      name,
      state: part.state ?? "on",
      platform: spec.platform,
      device: spec.name,
      areaId: spec.areaId,
      manufacturer: spec.manufacturer,
      model: spec.model,
      labels: part.labels,
      isDisabled: part.isDisabled,
      isHidden: part.isHidden,
      entityCategory: part.entityCategory,
      attributes: {
        ...(part.unit ? { unit_of_measurement: part.unit } : {}),
        ...(part.deviceClass ? { device_class: part.deviceClass } : {}),
      },
    };
  });
}

const battery: Part = {
  domain: "sensor",
  name: "Battery",
  state: "87",
  unit: "%",
  deviceClass: "battery",
  entityCategory: "diagnostic",
};

function room(spec: (typeof ROOMS)[number]): DemoEntity[] {
  const zigbee = { platform: "mqtt", areaId: spec.id };
  const entities = [
    ...device({
      name: `${spec.name} ceiling light`,
      areaId: spec.id,
      platform: "hue",
      manufacturer: "Signify",
      model: "LCA001",
      parts: [{ domain: "light", labels: ["lights"] }],
    }),
    ...device({
      ...zigbee,
      name: `${spec.name} motion sensor`,
      manufacturer: "Aqara",
      model: "RTCGQ11LM",
      parts: [
        { domain: "binary_sensor", name: "Motion", state: "off", deviceClass: "motion" },
        {
          domain: "sensor",
          name: "Illuminance",
          state: "120",
          unit: "lx",
          deviceClass: "illuminance",
        },
        battery,
        { domain: "sensor", name: "Signal", state: "112", entityCategory: "diagnostic" },
        {
          domain: "sensor",
          name: "Voltage",
          state: "3010",
          unit: "mV",
          deviceClass: "voltage",
          entityCategory: "diagnostic",
          isDisabled: true,
        },
      ],
    }),
  ];

  if (spec.window) {
    entities.push(
      ...device({
        ...zigbee,
        name: `${spec.name} window`,
        manufacturer: "Aqara",
        model: "MCCGQ11LM",
        parts: [{ domain: "binary_sensor", state: "off", deviceClass: "window" }, battery],
      }),
    );
  }
  if (spec.heating) {
    entities.push(
      ...device({
        ...zigbee,
        name: `${spec.name} thermostat`,
        manufacturer: "Danfoss",
        model: "Ally",
        parts: [
          { domain: "climate", state: "heat", labels: ["comfort"] },
          {
            domain: "sensor",
            name: "Temperature",
            state: "20.5",
            unit: "°C",
            deviceClass: "temperature",
          },
          battery,
          { domain: "number", name: "Offset", state: "0", entityCategory: "config" },
        ],
      }),
    );
  }

  return entities;
}

function plug({ name, areaId }: { name: string; areaId?: string }): DemoEntity[] {
  return device({
    name,
    areaId,
    platform: "shelly",
    manufacturer: "Shelly",
    model: "Plug S",
    parts: [
      { domain: "switch" },
      { domain: "sensor", name: "Power", state: "12", unit: "W", deviceClass: "power" },
      { domain: "sensor", name: "Energy", state: "41.2", unit: "kWh", deviceClass: "energy" },
      {
        domain: "sensor",
        name: "Device temperature",
        state: "38",
        unit: "°C",
        deviceClass: "temperature",
        entityCategory: "diagnostic",
      },
      {
        domain: "sensor",
        name: "Signal strength",
        state: "-61",
        unit: "dBm",
        deviceClass: "signal_strength",
        entityCategory: "diagnostic",
      },
      {
        domain: "sensor",
        name: "Uptime",
        state: "2026-11-20T08:00:00Z",
        entityCategory: "diagnostic",
        isDisabled: true,
      },
      { domain: "update", name: "Firmware", state: "off", entityCategory: "config" },
      { domain: "button", name: "Restart", state: "unknown", entityCategory: "config" },
    ],
  });
}

type PlainOptions = {
  entityId: string;
  name: string;
  platform: string;
  extra?: Partial<DemoEntity>;
};

function plain({ entityId, name, platform, extra = {} }: PlainOptions): DemoEntity {
  return { entityId, name, state: "on", platform, ...extra };
}

const heatPump = ({ name, parts }: { name: string; parts: Part[] }): DemoEntity[] =>
  device({ name, platform: "modbus", manufacturer: "Vaillant", model: "aroTHERM", parts });

const castDevice = (name: string): DemoEntity[] =>
  device({
    name,
    platform: "cast",
    manufacturer: "Google",
    model: name,
    parts: [{ domain: "media_player", state: "off" }],
  });

const smoke = (name: string): DemoEntity[] =>
  device({
    name,
    platform: "mqtt",
    manufacturer: "Heiman",
    model: "HS1SA",
    parts: [{ domain: "binary_sensor", state: "off", deviceClass: "smoke" }, battery],
  });

/** Phones of the companion app: their battery is left out of the battery view by default. */
const phone = ({
  name,
  manufacturer,
  level,
}: {
  name: string;
  manufacturer: string;
  level: string;
}) =>
  device({
    name,
    platform: "mobile_app",
    manufacturer,
    model: name,
    parts: [{ ...battery, name: "Battery level", state: level, entityCategory: undefined }],
  });

const ENTITIES: DemoEntity[] = [
  ...ROOMS.flatMap(room),
  ...phone({ name: "Pixel 8", manufacturer: "Google", level: "15" }),
  ...phone({ name: "iPhone", manufacturer: "Apple", level: "64" }),
  ...device({
    name: "Dining room floor lamp",
    areaId: "dining_room",
    platform: "hue",
    manufacturer: "Signify",
    model: "LTW012",
    parts: [{ domain: "light", labels: ["lights"] }],
  }),
  ...plug({ name: "Coffee machine", areaId: "kitchen" }),
  ...plug({ name: "Office desk", areaId: "office" }),
  ...plug({ name: "Washing machine plug", areaId: "basement" }),
  ...plug({ name: "Kitchen fridge" }),
  ...plug({ name: "Kitchen dishwasher" }),
  ...heatPump({
    name: "Heat pump outdoor unit",
    parts: [
      { domain: "sensor", name: "Power", state: "1800", unit: "W", deviceClass: "power" },
      {
        domain: "sensor",
        name: "Outside temperature",
        state: "4.5",
        unit: "°C",
        deviceClass: "temperature",
      },
      { domain: "binary_sensor", name: "Fault", state: "off", deviceClass: "problem" },
    ],
  }),
  ...heatPump({
    name: "Heat pump heating circuit",
    parts: [
      { domain: "sensor", name: "Flow", state: "35", unit: "°C", deviceClass: "temperature" },
      { domain: "sensor", name: "Return", state: "29", unit: "°C", deviceClass: "temperature" },
      { domain: "binary_sensor", name: "Pump", state: "on", deviceClass: "running" },
    ],
  }),
  ...heatPump({
    name: "Heat pump hot water",
    parts: [
      {
        domain: "sensor",
        name: "Temperature",
        state: "48",
        unit: "°C",
        deviceClass: "temperature",
      },
      { domain: "switch", name: "Boost", state: "off" },
    ],
  }),
  ...device({
    name: "FRITZ!Box 7590",
    platform: "fritz",
    manufacturer: "AVM",
    model: "FRITZ!Box 7590",
    parts: [
      {
        domain: "sensor",
        name: "Download",
        state: "48.2",
        unit: "Mbit/s",
        deviceClass: "data_rate",
      },
      { domain: "sensor", name: "Upload", state: "9.8", unit: "Mbit/s", deviceClass: "data_rate" },
      { domain: "sensor", name: "External IP", state: "203.0.113.7" },
      { domain: "binary_sensor", name: "Connection", deviceClass: "connectivity" },
      { domain: "switch", name: "Guest Wi-Fi", state: "off" },
      { domain: "button", name: "Restart", state: "unknown", entityCategory: "config" },
      { domain: "update", name: "Firmware", state: "off", entityCategory: "config" },
    ],
  }),
  ...device({
    name: "FRITZ!Repeater 3000",
    platform: "fritz",
    manufacturer: "AVM",
    model: "FRITZ!Repeater 3000",
    parts: [
      { domain: "binary_sensor", name: "Connection", deviceClass: "connectivity" },
      { domain: "update", name: "Firmware", state: "off", entityCategory: "config" },
    ],
  }),
  ...["Chromecast Ultra", "Nest Mini", "Google TV Streamer", "Lenovo Smart Display"].flatMap(
    castDevice,
  ),
  ...[
    "Smoke detector ground floor",
    "Smoke alarm upstairs",
    "Fire detector 3",
    "Detector attic stairs",
  ].flatMap(smoke),
  plain({ entityId: "sun.sun", name: "Sun", platform: "sun", extra: { state: "above_horizon" } }),
  plain({ entityId: "zone.home", name: "Home", platform: "zone", extra: { state: "2" } }),
  plain({ entityId: "zone.work", name: "Work", platform: "zone", extra: { state: "0" } }),
  plain({ entityId: "person.alex", name: "Alex", platform: "person", extra: { state: "home" } }),
  plain({ entityId: "person.sam", name: "Sam", platform: "person", extra: { state: "not_home" } }),
  plain({
    entityId: "calendar.family",
    name: "Family",
    platform: "local_calendar",
    extra: { state: "off" },
  }),
  plain({
    entityId: "weather.forecast_home",
    name: "Forecast Home",
    platform: "met",
    extra: { state: "cloudy" },
  }),
  plain({
    entityId: "update.home_assistant_core_update",
    name: "Home Assistant Core",
    platform: "hassio",
    extra: { state: "off" },
  }),
  plain({
    entityId: "update.hacs_update",
    name: "HACS",
    platform: "hacs",
    extra: { state: "off" },
  }),
  plain({
    entityId: "sensor.backup_last_successful_backup",
    name: "Last successful backup",
    platform: "backup",
    extra: {
      state: "2026-11-25T03:00:00Z",
      attributes: { device_class: "timestamp" },
    },
  }),
  plain({
    entityId: "sensor.open_windows",
    name: "Open windows",
    platform: "template",
    extra: { state: "1" },
  }),
  plain({
    entityId: "sensor.test_temperature",
    name: "Test temperature",
    platform: "template",
    extra: { state: "21" },
  }),
  plain({
    entityId: "switch.test_switch",
    name: "Test switch",
    platform: "template",
    extra: { state: "off" },
  }),
  plain({
    entityId: "sensor.old_meter",
    name: "Old meter",
    platform: "template",
    extra: { state: "1834", isStateOnly: true },
  }),
  plain({
    entityId: "sensor.legacy_outside_temperature",
    name: "Legacy outside temperature",
    platform: "template",
    extra: {
      state: "4",
      isStateOnly: true,
    },
  }),
];

type FlowSpec = {
  id: string;
  name: string;
  category?: string;
  uses: { trigger?: string[]; condition?: string[]; action?: string[] };
};

const idOf = ({ name, domain }: { name: string; domain: string }): string =>
  `${domain}.${slug(name)}`;

function automation(spec: FlowSpec): DemoEntity {
  const { trigger = [], condition = [], action = [] } = spec.uses;

  return {
    entityId: `automation.${slug(spec.name)}`,
    name: spec.name,
    state: "on",
    platform: "automation",
    uniqueId: spec.id,
    category: spec.category,
    config: {
      id: spec.id,
      alias: spec.name,
      description: "",
      mode: "single",
      triggers: trigger.map((entityId) => ({ trigger: "state", entity_id: entityId, to: "on" })),
      conditions: condition.map((entityId) => ({
        condition: "state",
        entity_id: entityId,
        state: "on",
      })),
      actions: action.map((entityId) => ({
        action: "homeassistant.turn_on",
        target: { entity_id: entityId },
      })),
    },
  };
}

function lightOnMotion({
  roomName,
  id,
  category,
}: {
  roomName: string;
  id: string;
  category?: string;
}): DemoEntity {
  return automation({
    id,
    name: `${roomName} light on motion`,
    category,
    uses: {
      trigger: [idOf({ name: `${roomName} motion sensor Motion`, domain: "binary_sensor" })],
      condition: [
        idOf({ name: `${roomName} motion sensor Illuminance`, domain: "sensor" }),
        "binary_sensor.anyone_home",
      ],
      action: [idOf({ name: `${roomName} ceiling light`, domain: "light" })],
    },
  });
}

const HEATED = ROOMS.filter((item) => item.heating);

const FLOWS: DemoEntity[] = [
  lightOnMotion({ roomName: "Kitchen", id: "1764100000001", category: "House/Kitchen/Lights" }),
  lightOnMotion({ roomName: "Office", id: "1764100000002", category: "House/Office" }),
  lightOnMotion({ roomName: "Guest room", id: "1764100000003", category: "House/Guest room" }),
  lightOnMotion({ roomName: "Kids room", id: "1764100000004" }),
  lightOnMotion({ roomName: "Basement", id: "1764100000005" }),
  automation({
    id: "1764100000006",
    name: "Cooking mode",
    category: "House/Kitchen/Cooking",
    uses: { action: ["light.kitchen_ceiling_light", "switch.coffee_machine"] },
  }),
  automation({
    id: "1764100000007",
    name: "Window open: heating off",
    category: "Climate",
    uses: {
      trigger: HEATED.map((item) => idOf({ name: `${item.name} window`, domain: "binary_sensor" })),
      action: HEATED.map((item) => idOf({ name: `${item.name} thermostat`, domain: "climate" })),
    },
  }),
  automation({
    id: "1764100000008",
    name: "Heat pump fault",
    category: "Climate",
    uses: { trigger: ["binary_sensor.heat_pump_outdoor_unit_fault"] },
  }),
  automation({
    id: "1764100000009",
    name: "Window warning",
    category: "Security",
    uses: { trigger: ["sensor.open_windows"], condition: ["person.alex", "person.sam"] },
  }),
  automation({
    id: "1764100000010",
    name: "Smoke alarm",
    uses: {
      trigger: [
        "binary_sensor.smoke_detector_ground_floor",
        "binary_sensor.smoke_alarm_upstairs",
        "binary_sensor.fire_detector_3",
        "binary_sensor.detector_attic_stairs",
      ],
    },
  }),
  automation({
    id: "1764100000011",
    name: "Laundry finished",
    uses: { trigger: ["sensor.washing_machine_plug_power"] },
  }),
];

/** Battery levels of the demo devices (by device), and devices that stopped reporting (hours ago). */
const BATTERY_LEVELS: Record<string, string> = {
  "Kitchen motion sensor": "8",
  "Office window": "27",
  "Dining room thermostat": "22",
  "Guest room motion sensor": "64",
  "Kids room window": "41",
  "Attic motion sensor": "96",
  "Basement motion sensor": "54",
};
const SILENT_DEVICES: Record<string, number> = {
  "Guest room motion sensor": 4 * 24,
  "Kids room thermostat": 15,
};
/** Devices whose entities are all "unavailable" since this many hours (e.g. a Zigbee device off). */
const UNAVAILABLE_DEVICES: Record<string, number> = {
  "Attic motion sensor": 20,
};
const HOUR_MS = 60 * 60 * 1000;
const hoursAgo = (hours: number): string => new Date(Date.now() - hours * HOUR_MS).toISOString();

function withBatteryStory(entity: DemoEntity): DemoEntity {
  const device = entity.device ?? "";
  const level = BATTERY_LEVELS[device];
  const silentHours = SILENT_DEVICES[device];
  const unavailableHours = UNAVAILABLE_DEVICES[device];
  const isBattery = entity.attributes?.device_class === "battery";
  const reported = silentHours === undefined ? undefined : hoursAgo(silentHours);

  if (unavailableHours !== undefined) {
    const since = hoursAgo(unavailableHours);
    return { ...entity, state: "unavailable", lastChanged: since, lastReported: since };
  }
  return {
    ...entity,
    ...(isBattery && level ? { state: level } : {}),
    ...(reported ? { lastChanged: reported, lastReported: reported } : {}),
  };
}

export const SORTING_ENTITIES: DemoEntity[] = [...ENTITIES, ...FLOWS].map(withBatteryStory);
