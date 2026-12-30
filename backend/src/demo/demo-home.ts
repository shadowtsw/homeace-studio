import type { HaPlatformDescription, HaServices } from "../editor/catalog.mapper";
import type {
  HaArea,
  HaConfigEntry,
  HaFloor,
  HaLabel,
  HaTag,
  HaManifest,
  HaTranslations,
} from "../ha/ha.types";
import type { Overlay } from "../overlay/overlay.model";
import { DEMO_CONDITIONS, DEMO_TRIGGERS, demoBlockTexts } from "./demo-blocks";
import { DEMO_EVENT_DEVICES } from "./demo-event-devices";
import {
  DEMO_DEVICE_AUTOMATION,
  DEMO_DEVICE_SCRIPT,
  DEMO_PHONE,
  deviceBlockTexts,
} from "./demo-device-blocks";
import {
  SORTING_AREA_FLOORS,
  SORTING_AREAS,
  SORTING_ENTITIES,
  SORTING_FLOORS,
  SORTING_INTEGRATIONS,
} from "./demo-sorting-home";
import { demoStateTexts, STATE_LANGUAGES } from "./demo-states";
import { DEMO_TEMPLATE_WORDS } from "./demo-template-words";
import { createDemoTraces, type DemoTrace } from "./demo-traces";

/** Config entry IDs of the demo's template helpers (ULIDs like HA's, also their unique IDs). */
const TEMPLATE_ENTRY = {
  solarSurplus: "01DEMOTEMPLATESOLARSURPLUS",
  terraceTooCold: "01DEMOTEMPLATETERRACECOLD0",
  wallboxCharging: "01DEMOTEMPLATEWALLBOXCHARG",
} as const;

/**
 * One entity of the demo home, in a compact form the fake HA turns into registry entries and
 * states.
 */
export type DemoEntity = {
  entityId: string;
  name: string;
  state: string;
  /** Integration that owns it; automations, scripts and helpers use their domain. */
  platform: string;
  uniqueId?: string;
  /** Device it belongs to (its name); its area goes to the device, like HA does it. */
  device?: string;
  /**
   * Makes `device` a child device of this one (HA 2026.9+, e.g. an outlet of a power strip); the
   * area then goes to the parent and the child has none of its own.
   */
  parentDevice?: string;
  /** Category path in the entity's scope, e.g. "House/Terrace". */
  category?: string;
  areaId?: string;
  labels?: string[];
  icon?: string;
  /** Set for config-entry helpers such as template sensors. */
  configEntryId?: string;
  /** Group helpers: options besides the members (from `attributes.entity_id`), e.g. `{ all: true }`. */
  groupOptions?: Record<string, unknown>;
  /** Template helpers: what HA stores as the options of the config entry (without its kind). */
  templateOptions?: Record<string, unknown>;
  /** Schedule helpers: the week HA stores (monday … sunday); the state follows from it. */
  scheduleWeek?: Record<string, unknown>;
  isDisabled?: boolean;
  isHidden?: boolean;
  /** "diagnostic" (battery, signal) or "config" (restart button); like integrations mark them. */
  entityCategory?: "config" | "diagnostic";
  /** Set on the device, like HA's device registry has them. */
  manufacturer?: string;
  model?: string;
  /** Only a state, no registry entry: YAML without unique_id. */
  isStateOnly?: boolean;
  attributes?: Record<string, unknown>;
  /** When the state last changed; defaults to now. */
  lastChanged?: string;
  /** When the integration last reported, also unchanged (HA's last_reported); defaults to lastChanged. */
  lastReported?: string;
  /** Automation or script config, as automations.yaml / scripts.yaml store it. */
  config?: Record<string, unknown>;
  /** Event entities: what HA's history keeps of their last events (Fund 18). */
  eventHistory?: DemoEventRow[];
};

/** One event in the history of an event entity: when, its kind and what it brought besides. */
export type DemoEventRow = {
  minutesAgo: number;
  eventType: string;
  values: Record<string, string>;
};

export type DemoHome = {
  areas: HaArea[];
  floors: HaFloor[];
  labels: HaLabel[];
  tags: HaTag[];
  entities: DemoEntity[];
  helperConfigEntries: HaConfigEntry[];
  /** Integration names (`manifest/list`). */
  integrations: HaManifest[];
  services: HaServices;
  /** The kinds of triggers and conditions HA describes, by key ("light.turned_on"). */
  triggers: Record<string, HaPlatformDescription>;
  conditions: Record<string, HaPlatformDescription>;
  /**
   * Per language, per translation category ("services"), HA's flat translation keys. A language may
   * lack a category; then it is in English.
   */
  translations: Record<string, Record<string, HaTranslations>>;
  /** Runs of automations and scripts (trace/list, trace/get). */
  traces: DemoTrace[];
  /** Own extras the demo starts with: folder colors, favorites, notes. */
  overlay: Pick<Overlay, "folderColors" | "favorites" | "notes">;
};

/** HA's editor stores durations like this. */
function duration({
  minutes,
  seconds = 0,
}: {
  minutes: number;
  seconds?: number;
}): Record<string, number> {
  return { hours: 0, minutes, seconds, milliseconds: 0 };
}

function target(domain: string): HaPlatformDescription["target"] {
  return { entity: [{ domain: [domain] }] };
}

const NUMBER_PERCENT = { number: { min: 0, max: 100, unit_of_measurement: "%", mode: "slider" } };
const TRANSITION = { number: { min: 0, max: 300, unit_of_measurement: "seconds" } };
/** How HA describes the field of an option: one of the states the target can have. */
const OPTION_OF_TARGET = { state: { hide_states: ["unavailable", "unknown"] } };

const SERVICES: HaServices = {
  light: {
    turn_on: {
      target: target("light"),
      // HA names the transition in words ("seconds"); the app writes its own "s" (0.17 review side finding)
      fields: {
        brightness_pct: { selector: NUMBER_PERCENT },
        transition: { selector: TRANSITION },
      },
    },
    turn_off: { target: target("light") },
  },
  cover: {
    open_cover: { target: target("cover") },
    close_cover: { target: target("cover") },
  },
  switch: { turn_on: { target: target("switch") }, turn_off: { target: target("switch") } },
  input_boolean: {
    turn_on: { target: target("input_boolean") },
    turn_off: { target: target("input_boolean") },
  },
  automation: {
    trigger: { target: target("automation") },
    turn_off: { target: target("automation") },
  },
  valve: { open_valve: { target: target("valve") }, close_valve: { target: target("valve") } },
  climate: {
    set_temperature: {
      target: target("climate"),
      fields: {
        temperature: {
          required: true,
          selector: { number: { min: 7, max: 35, step: 0.5, unit_of_measurement: "°C" } },
        },
      },
    },
  },
  notify: {
    mobile_app_pixel_8: { description: "Sends a notification to Pixel 8" },
    mobile_app_iphone: { description: "Sends a notification to iPhone" },
    telegram_family: { description: "Sends a message to Telegram" },
    notify: {
      fields: {
        message: { required: true, selector: { text: {} } },
        title: { selector: { text: {} } },
      },
    },
  },
  counter: { increment: { target: target("counter") } },
  input_select: {
    select_option: {
      target: target("input_select"),
      fields: { option: { required: true, selector: OPTION_OF_TARGET } },
    },
  },
  select: {
    select_option: {
      target: target("select"),
      fields: { option: { required: true, selector: OPTION_OF_TARGET } },
    },
  },
  // HA calls the value of a number entity a text; its bounds says the entity itself (Fund 88)
  number: {
    set_value: {
      target: target("number"),
      fields: { value: { required: true, selector: { text: {} } } },
    },
  },
  // As HA describes it: its own bounds say nothing about the helper it goes to (Fund 88)
  input_number: {
    set_value: {
      target: target("input_number"),
      fields: {
        value: {
          required: true,
          selector: { number: { min: 0, max: 9223372036854776000, step: 0.001, mode: "box" } },
        },
      },
    },
  },
  input_text: {
    set_value: {
      target: target("input_text"),
      fields: { value: { required: true, selector: { text: {} } } },
    },
  },
  timer: { start: { target: target("timer") } },
  alarm_control_panel: { alarm_arm_away: { target: target("alarm_control_panel") } },
  scene: { turn_on: { target: target("scene") } },
  script: { turn_on: { target: target("script") } },
};

/** Service names and field names, as `frontend/get_translations` delivers them. */
const SERVICE_TEXTS: Record<string, Record<string, string>> = {
  en: {
    "light.turn_on": "Turn on",
    "light.turn_on.brightness_pct": "Brightness",
    "light.turn_on.transition": "Transition",
    "light.turn_off": "Turn off",
    "cover.open_cover": "Open",
    "cover.close_cover": "Close",
    "switch.turn_on": "Turn on",
    "switch.turn_off": "Turn off",
    "input_boolean.turn_on": "Turn on",
    "input_boolean.turn_off": "Turn off",
    "automation.trigger": "Trigger",
    "automation.turn_off": "Turn off",
    "valve.open_valve": "Open",
    "valve.close_valve": "Close",
    "climate.set_temperature": "Set target temperature",
    "climate.set_temperature.temperature": "Temperature",
    "notify.notify": "Send a notification",
    "notify.notify.message": "Message",
    "notify.notify.title": "Title",
    "counter.increment": "Increment",
    "select.select_option": "Select",
    "select.select_option.option": "Option",
    "number.set_value": "Set value",
    "number.set_value.value": "Value",
    "input_select.select_option": "Select",
    "input_select.select_option.option": "Option",
    "input_number.set_value": "Set value",
    "input_number.set_value.value": "Value",
    "input_text.set_value": "Set value",
    "input_text.set_value.value": "Value",
    "timer.start": "Start",
    "alarm_control_panel.alarm_arm_away": "Arm away",
    "scene.turn_on": "Activate",
    "script.turn_on": "Turn on",
  },
  de: {
    "light.turn_on": "Einschalten",
    "light.turn_on.brightness_pct": "Helligkeit",
    "light.turn_on.transition": "Übergang",
    "light.turn_off": "Ausschalten",
    "cover.open_cover": "Öffnen",
    "cover.close_cover": "Schließen",
    "switch.turn_on": "Einschalten",
    "switch.turn_off": "Ausschalten",
    "input_boolean.turn_on": "Einschalten",
    "input_boolean.turn_off": "Ausschalten",
    "automation.trigger": "Ausführen",
    "automation.turn_off": "Ausschalten",
    "valve.open_valve": "Öffnen",
    "valve.close_valve": "Schließen",
    "climate.set_temperature": "Zieltemperatur einstellen",
    "climate.set_temperature.temperature": "Temperatur",
    "notify.notify": "Benachrichtigung senden",
    "notify.notify.message": "Nachricht",
    "notify.notify.title": "Titel",
    "counter.increment": "Erhöhen",
    "select.select_option": "Auswählen",
    "select.select_option.option": "Option",
    "number.set_value": "Wert festlegen",
    "number.set_value.value": "Wert",
    "input_select.select_option": "Auswählen",
    "input_select.select_option.option": "Option",
    "input_number.set_value": "Wert festlegen",
    "input_number.set_value.value": "Wert",
    "input_text.set_value": "Wert festlegen",
    "input_text.set_value.value": "Wert",
    "timer.start": "Starten",
    "alarm_control_panel.alarm_arm_away": "Abwesend scharf schalten",
    "scene.turn_on": "Aktivieren",
    "script.turn_on": "Einschalten",
  },
};

/**
 * "light.turn_on.brightness_pct" → "component.light.services.turn_on.fields.brightness_pct.name".
 */
function toTranslationKeys(texts: Record<string, string>): HaTranslations {
  return Object.fromEntries(
    Object.entries(texts).map(([key, text]) => {
      const [domain, service, field] = key.split(".");
      const prefix = `component.${domain}.services.${service}`;

      return [field ? `${prefix}.fields.${field}.name` : `${prefix}.name`, text];
    }),
  );
}

/** HA's texts in one language; names of blocks only where the demo has them in it. */
function translationsIn(language: string): Record<string, HaTranslations> {
  const services = SERVICE_TEXTS[language];
  const blocks = services
    ? {
        services: toTranslationKeys(services),
        device_automation: deviceBlockTexts(language),
        ...demoBlockTexts(language),
      }
    : {};

  const templateWords = DEMO_TEMPLATE_WORDS[language];

  return {
    ...blocks,
    config: { ...templateWords?.config },
    entity_component: { ...demoStateTexts(language), ...templateWords?.entity_component },
  };
}

/** An ISO time some days back, for states and last runs. */
function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

type SensorOptions = {
  entityId: string;
  name: string;
  state: string;
  unit?: string;
  place?: { device: string; parentDevice?: string; areaId?: string };
};

function sensor({ entityId, name, state, unit, place }: SensorOptions): DemoEntity {
  return {
    entityId,
    name,
    state,
    platform: "demo",
    attributes: unit ? { unit_of_measurement: unit } : {},
    device: place?.device,
    parentDevice: place?.parentDevice,
    areaId: place?.areaId,
  };
}

/** A light with white tones and colours, and one with white tones only (HA's colour modes). */
const COLOR_LIGHT = {
  supported_color_modes: ["color_temp", "hs"],
  min_color_temp_kelvin: 2000,
  max_color_temp_kelvin: 6500,
};
const WHITE_LIGHT = {
  supported_color_modes: ["color_temp"],
  min_color_temp_kelvin: 2700,
  max_color_temp_kelvin: 6500,
};

function withAttributes({
  entity,
  attributes,
}: {
  entity: DemoEntity;
  attributes: Record<string, unknown>;
}): DemoEntity {
  return { ...entity, attributes: { ...entity.attributes, ...attributes } };
}

/** Devices the flows refer to. They are not listed themselves, but give the chips their names. */
const MOTION = { device: "Terrace motion sensor", areaId: "terrace" };
const DOOR = { device: "Front door sensor", areaId: "hallway" };
const HALL_SWITCH = { device: "Hallway switch", areaId: "hallway" };
const IRRIGATION = { device: "Lawn irrigation", areaId: "garden" };
const INVERTER = { device: "Inverter", areaId: "garage" };
const powerStripOutlet = (outlet: number) => ({
  device: `Outlet ${outlet}`,
  parentDevice: "Living room power strip",
  areaId: "living_room",
});

/**
 * Plain entities sorted into folders (a category in HomeAce Studio's own scope); the rest wait
 * unsorted, so the demo shows both.
 */
const ENTITY_FOLDERS: Partial<Record<string, string>> = {
  "binary_sensor.terrace_motion": "House/Terrace",
  "light.terrace": "House/Terrace",
  "cover.awning": "House/Terrace",
  "sensor.wind_speed": "House/Terrace",
  "light.garden_paths": "House/Garden",
  "sensor.lawn_moisture": "House/Garden",
  "valve.lawn_irrigation": "House/Garden",
  "sensor.solar_power": "Energy/Solar",
  "sensor.house_consumption": "Energy/Solar",
  "switch.wallbox": "Energy/Solar",
  "climate.bathroom": "Climate/Bathroom",
};

function inEntityFolder(entity: DemoEntity): DemoEntity {
  const category = ENTITY_FOLDERS[entity.entityId];
  if (!category) return entity;

  return { ...entity, category };
}

const DEVICES: DemoEntity[] = [
  withAttributes({
    entity: sensor({
      entityId: "binary_sensor.terrace_motion",
      name: "Terrace motion",
      state: "off",
      place: MOTION,
    }),
    attributes: {
      device_class: "motion",
    },
  }),
  withAttributes({
    entity: sensor({
      entityId: "sensor.terrace_motion_battery",
      name: "Terrace motion sensor Battery",
      state: "78",
      unit: "%",
      place: MOTION,
    }),
    attributes: { device_class: "battery" },
  }),
  sensor({
    entityId: "sensor.terrace_motion_temperature",
    name: "Terrace motion sensor Temperature",
    state: "12.4",
    unit: "°C",
    place: MOTION,
  }),
  withAttributes({
    entity: sensor({
      entityId: "binary_sensor.front_door",
      name: "Front door",
      state: "off",
      place: DOOR,
    }),
    attributes: {
      device_class: "door",
    },
  }),
  withAttributes({
    entity: sensor({
      entityId: "sensor.front_door_battery",
      name: "Front door sensor Battery",
      state: "91",
      unit: "%",
      place: DOOR,
    }),
    attributes: { device_class: "battery" },
  }),
  withAttributes({
    entity: sensor({ entityId: "binary_sensor.anyone_home", name: "Anyone home", state: "on" }),
    attributes: {
      device_class: "occupancy",
    },
  }),
  // Event entities (finding 11): the state is when the last event came, the attribute what it was.
  // A wall switch through Zigbee2MQTT sends raw words, which HA shows raw too.
  withAttributes({
    entity: sensor({
      entityId: "event.hallway_switch_action",
      name: "Hallway switch Action",
      state: new Date(Date.now() - 9_000).toISOString(),
      place: HALL_SWITCH,
    }),
    attributes: {
      device_class: "button",
      event_type: "2_short_release",
      event_types: ["1_short_release", "2_short_release", "1_long_press", "2_long_press"],
    },
  }),
  // Never rung since HA started: no event yet, so the state is "unknown"
  withAttributes({
    entity: sensor({
      entityId: "event.front_door_bell",
      name: "Front door sensor Doorbell",
      state: "unknown",
      place: DOOR,
    }),
    attributes: { device_class: "doorbell", event_type: null, event_types: ["ring"] },
  }),
  withAttributes({
    entity: sensor({
      entityId: "light.terrace",
      name: "Terrace light",
      state: "off",
      place: {
        device: "Terrace light",
        areaId: "terrace",
      },
    }),
    attributes: { ...COLOR_LIGHT, effect_list: ["none", "candle", "rainbow"] },
  }),
  withAttributes({
    entity: sensor({
      entityId: "light.garden_paths",
      name: "Garden path lights",
      state: "off",
      place: {
        device: "Garden path lights",
        areaId: "garden",
      },
    }),
    attributes: { supported_color_modes: ["brightness"] },
  }),
  withAttributes({
    entity: sensor({
      entityId: "light.living_room",
      name: "Living room light",
      state: "on",
      place: {
        device: "Ceiling light",
        areaId: "living_room",
      },
    }),
    attributes: {
      ...WHITE_LIGHT,
      brightness: 255,
      color_mode: "color_temp",
      color_temp_kelvin: 4000,
    },
  }),
  withAttributes({
    entity: sensor({
      entityId: "light.living_room_floor_lamp",
      name: "Floor lamp",
      state: "off",
      place: {
        device: "Floor lamp",
        areaId: "living_room",
      },
    }),
    attributes: COLOR_LIGHT,
  }),
  withAttributes({
    entity: sensor({
      entityId: "cover.awning",
      name: "Awning",
      state: "open",
      place: { device: "Awning", areaId: "terrace" },
    }),
    attributes: { current_position: 100 },
  }),
  sensor({
    entityId: "sensor.wind_speed",
    name: "Wind speed",
    state: "12",
    unit: "km/h",
    place: {
      device: "Weather station",
      areaId: "terrace",
    },
  }),
  sensor({
    entityId: "sensor.lawn_moisture",
    name: "Lawn moisture",
    state: "34",
    unit: "%",
    place: IRRIGATION,
  }),
  sensor({
    entityId: "valve.lawn_irrigation",
    name: "Lawn irrigation",
    state: "closed",
    place: IRRIGATION,
  }),
  withAttributes({
    entity: sensor({
      entityId: "sensor.solar_power",
      name: "Solar power",
      state: "3420",
      unit: "W",
      place: INVERTER,
    }),
    attributes: { device_class: "power", state_class: "measurement" },
  }),
  sensor({
    entityId: "sensor.house_consumption",
    name: "House consumption",
    state: "1580",
    unit: "W",
    place: INVERTER,
  }),
  sensor({
    entityId: "switch.wallbox",
    name: "Wallbox",
    state: "off",
    place: { device: "Wallbox", areaId: "garage" },
  }),
  // Like HA 2026.12 splits multi-outlet plugs: each outlet is a child device named on its own.
  sensor({
    entityId: "switch.power_strip_outlet_1",
    name: "Outlet 1",
    state: "on",
    place: powerStripOutlet(1),
  }),
  sensor({
    entityId: "switch.power_strip_outlet_2",
    name: "Outlet 2",
    state: "off",
    place: powerStripOutlet(2),
  }),
  {
    ...sensor({
      entityId: "sensor.washing_machine_power",
      name: "Washing machine power",
      state: "unavailable",
      unit: "W",
    }),
    lastChanged: daysAgo(3),
  },
  withAttributes({
    entity: sensor({
      entityId: "climate.bathroom",
      name: "Bathroom heating",
      state: "heat",
      place: {
        device: "Bathroom thermostat",
        areaId: "bathroom",
      },
    }),
    attributes: {
      hvac_modes: ["off", "heat", "auto"],
      temperature: 22,
      current_temperature: 21.5,
      min_temp: 7,
      max_temp: 30,
      target_temp_step: 0.5,
    },
  }),
  sensor({
    entityId: "alarm_control_panel.home",
    name: "Alarm system",
    state: "disarmed",
    place: {
      device: "Alarm panel",
      areaId: "hallway",
    },
  }),
  // Entities an action sets (0.18): two selections with options of their own, one number with bounds
  withAttributes({
    entity: sensor({
      entityId: "select.washing_machine_program",
      name: "Washing machine program",
      state: "Cotton",
    }),
    attributes: { options: ["Cotton", "Delicates", "Eco"] },
  }),
  withAttributes({
    entity: sensor({
      entityId: "select.dishwasher_program",
      name: "Dishwasher program",
      state: "Auto",
    }),
    attributes: { options: ["Auto", "Eco", "Quick"] },
  }),
  withAttributes({
    entity: sensor({
      entityId: "number.boiler_water_temperature",
      name: "Boiler water temperature",
      state: "55",
      unit: "°C",
    }),
    attributes: { min: 40, max: 70, step: 1 },
  }),
];

const AUTOMATIONS: DemoEntity[] = [
  {
    entityId: "automation.terrace_light_on_motion",
    name: "Terrace light on motion",
    state: "on",
    platform: "automation",
    uniqueId: "1718034411822",
    category: "House/Terrace",
    areaId: "terrace",
    labels: ["lights"],
    config: {
      id: "1718034411822",
      alias: "Terrace light on motion",
      description: "Turns the terrace light on at night when someone walks by.",
      mode: "restart",
      triggers: [{ trigger: "state", entity_id: "binary_sensor.terrace_motion", to: "on" }],
      conditions: [
        { condition: "sun", after: "sunset" },
        { condition: "state", entity_id: "light.terrace", state: "off" },
      ],
      actions: [
        {
          action: "light.turn_on",
          target: { entity_id: "light.terrace" },
          data: { brightness_pct: 70 },
        },
        { delay: duration({ minutes: 5 }) },
        { action: "light.turn_off", target: { entity_id: "light.terrace" } },
      ],
    },
  },
  {
    entityId: "automation.retract_awning_in_wind",
    name: "Retract awning in strong wind",
    state: "on",
    platform: "automation",
    uniqueId: "1718034529301",
    category: "House/Terrace",
    areaId: "terrace",
    labels: ["weather"],
    config: {
      id: "1718034529301",
      alias: "Retract awning in strong wind",
      description: "",
      mode: "single",
      triggers: [
        {
          trigger: "numeric_state",
          entity_id: "sensor.wind_speed",
          above: 40,
          for: duration({ minutes: 1 }),
        },
      ],
      conditions: [{ condition: "state", entity_id: "cover.awning", state: "open" }],
      actions: [
        { action: "cover.close_cover", target: { entity_id: "cover.awning" } },
        {
          action: "notify.notify",
          data: { message: "Awning retracted because of strong wind", title: "Terrace" },
        },
      ],
    },
  },
  {
    entityId: "automation.morning_garden_watering",
    name: "Morning garden watering",
    state: "on",
    platform: "automation",
    uniqueId: "1719211800442",
    category: "House/Garden",
    areaId: "garden",
    labels: ["water"],
    config: {
      id: "1719211800442",
      alias: "Morning garden watering",
      description: "Waters the lawn early, twice as long when the soil is dry.",
      mode: "single",
      triggers: [{ trigger: "time", at: "05:30:00" }],
      conditions: [],
      actions: [
        { action: "valve.open_valve", target: { entity_id: "valve.lawn_irrigation" } },
        {
          if: [{ condition: "numeric_state", entity_id: "sensor.lawn_moisture", below: 20 }],
          then: [{ delay: duration({ minutes: 30 }) }],
          else: [{ delay: duration({ minutes: 15 }) }],
        },
        { action: "valve.close_valve", target: { entity_id: "valve.lawn_irrigation" } },
      ],
    },
  },
  {
    entityId: "automation.front_door_left_open",
    name: "Front door left open",
    state: "on",
    platform: "automation",
    uniqueId: "1720004100918",
    category: "House/Entrance",
    areaId: "hallway",
    labels: ["security"],
    config: {
      id: "1720004100918",
      alias: "Front door left open",
      description: "",
      mode: "single",
      triggers: [
        {
          trigger: "state",
          entity_id: "binary_sensor.front_door",
          to: "on",
          for: duration({ minutes: 5 }),
        },
      ],
      conditions: [],
      actions: [
        {
          action: "notify.notify",
          data: { message: "The front door has been open for 5 minutes" },
        },
      ],
    },
  },
  {
    entityId: "automation.solar_surplus_to_wallbox",
    name: "Solar surplus into the wallbox",
    state: "on",
    platform: "automation",
    uniqueId: "1721300022100",
    category: "Energy/Solar",
    areaId: "garage",
    labels: ["energy"],
    config: {
      id: "1721300022100",
      alias: "Solar surplus into the wallbox",
      description: "Charges the car once more than 1.5 kW are left over for 10 minutes.",
      mode: "single",
      triggers: [
        {
          trigger: "numeric_state",
          entity_id: "sensor.solar_surplus",
          above: 1500,
          for: duration({ minutes: 10 }),
        },
      ],
      conditions: [{ condition: "state", entity_id: "switch.wallbox", state: "off" }],
      actions: [
        { action: "switch.turn_on", target: { entity_id: "switch.wallbox" } },
        { action: "counter.increment", target: { entity_id: "counter.solar_surplus_days" } },
      ],
    },
  },
  {
    entityId: "automation.washing_machine_done",
    name: "Washing machine done",
    state: "on",
    platform: "automation",
    uniqueId: "1722448800031",
    category: "Notifications",
    labels: ["comfort"],
    config: {
      id: "1722448800031",
      alias: "Washing machine done",
      description: "",
      mode: "single",
      triggers: [
        {
          trigger: "numeric_state",
          entity_id: "sensor.washing_machine_power",
          below: 5,
          for: duration({ minutes: 3 }),
        },
      ],
      conditions: [
        { condition: "state", entity_id: "input_select.washing_machine_status", state: "Running" },
      ],
      actions: [
        {
          action: "input_select.select_option",
          target: { entity_id: "input_select.washing_machine_status" },
          data: { option: "Done" },
        },
        { action: "notify.notify", data: { message: "The laundry is done" } },
      ],
    },
  },
  {
    // Made from a blueprint file that is gone: HA shows it as unavailable (0.17 "fehlt", "Steht still")
    entityId: "automation.dryer_done",
    name: "Dryer done",
    state: "unavailable",
    platform: "automation",
    uniqueId: "1722448800032",
    category: "Notifications",
    config: {
      id: "1722448800032",
      alias: "Dryer done",
      description: "",
      use_blueprint: {
        path: "community/appliance_done.yaml",
        input: { power_sensor: "sensor.dryer_power", message: "The dryer is done" },
      },
    },
  },
  {
    // A large blueprint in use: three values set, the rest by default (0.17 recipe card: starts
    // on "Geändert")
    entityId: "automation.office_climate",
    name: "Office climate",
    state: "on",
    platform: "automation",
    uniqueId: "1722448800033",
    category: "Climate",
    areaId: "office",
    config: {
      id: "1722448800033",
      alias: "Office climate",
      description: "",
      use_blueprint: {
        path: "demo/room_climate.yaml",
        input: {
          thermostat: "climate.office_thermostat",
          comfort_temp: 22,
          windows: ["binary_sensor.office_window"],
        },
      },
    },
  },
  {
    entityId: "automation.preheat_bathroom",
    attributes: { last_triggered: daysAgo(160) },
    name: "Preheat the bathroom",
    state: "off",
    platform: "automation",
    uniqueId: "1709802012004",
    category: "Climate/Bathroom",
    areaId: "bathroom",
    labels: ["comfort"],
    config: {
      id: "1709802012004",
      alias: "Preheat the bathroom",
      description: "",
      mode: "single",
      triggers: [{ trigger: "time", at: "06:15:00" }],
      conditions: [
        { condition: "time", weekday: ["mon", "tue", "wed", "thu", "fri"] },
        { condition: "state", entity_id: "binary_sensor.anyone_home", state: "on" },
        // A formula that stays a formula, for the formula window (0.17 #7)
        {
          condition: "template",
          value_template: "{{ states('sensor.terrace_motion_temperature') | float < 18 }}",
        },
      ],
      actions: [
        {
          action: "climate.set_temperature",
          target: { entity_id: "climate.bathroom" },
          data: { temperature: 22 },
        },
      ],
    },
  },
  {
    entityId: "automation.arm_alarm_when_leaving",
    name: "Arm the alarm when everyone left",
    state: "on",
    platform: "automation",
    uniqueId: "1710240099876",
    category: "Security",
    labels: ["security"],
    config: {
      id: "1710240099876",
      alias: "Arm the alarm when everyone left",
      description: "",
      mode: "single",
      triggers: [
        {
          trigger: "state",
          entity_id: "binary_sensor.anyone_home",
          to: "off",
          for: duration({ minutes: 10 }),
        },
      ],
      conditions: [{ condition: "state", entity_id: "input_boolean.guest_mode", state: "off" }],
      actions: [
        { action: "scene.turn_on", target: { entity_id: "scene.nobody_home" } },
        {
          action: "alarm_control_panel.alarm_arm_away",
          target: { entity_id: "alarm_control_panel.home" },
        },
      ],
    },
  },
  {
    entityId: "automation.old_light_switch_test",
    attributes: { last_triggered: null },
    name: "Old light switch test",
    state: "off",
    platform: "automation",
    uniqueId: "1702201100012",
    labels: [],
    config: {
      id: "1702201100012",
      alias: "Old light switch test",
      description: "",
      mode: "single",
      triggers: [{ trigger: "state", entity_id: "binary_sensor.front_door", to: "on" }],
      conditions: [],
      actions: [{ action: "light.turn_on", target: { entity_id: "light.terrace" } }],
    },
  },
  {
    entityId: "automation.coming_home",
    name: "Coming home",
    state: "on",
    platform: "automation",
    uniqueId: "1724000300115",
    category: "House/Entrance",
    areaId: "hallway",
    labels: ["comfort"],
    config: {
      id: "1724000300115",
      alias: "Coming home",
      description: "",
      mode: "single",
      triggers: [
        { trigger: "tag", tag_id: "demo-tag-door" },
        { trigger: "zone", entity_id: "person.alex", zone: "zone.home", event: "enter" },
      ],
      // The short form of "or"
      conditions: [
        {
          or: [
            { condition: "sun", after: "sunset" },
            { condition: "state", entity_id: "input_boolean.guest_mode", state: "on" },
          ],
        },
      ],
      actions: [{ action: "scene.turn_on", target: { entity_id: "scene.cozy_evening" } }],
    },
  },
  {
    entityId: "automation.good_night_by_voice",
    name: "Good night by voice",
    state: "on",
    platform: "automation",
    uniqueId: "1724000300116",
    category: "Routines",
    labels: ["comfort"],
    config: {
      id: "1724000300116",
      alias: "Good night by voice",
      description: "",
      mode: "single",
      triggers: [
        { trigger: "conversation", command: ["good night", "[it is] (bedtime|time for bed)"] },
      ],
      conditions: [],
      actions: [
        { set_conversation_response: "Sleep well, the house is going to bed." },
        { action: "script.turn_on", target: { entity_id: "script.good_night" } },
      ],
    },
  },
  {
    entityId: "automation.heads_up",
    name: "Heads-up on the phone",
    state: "on",
    platform: "automation",
    uniqueId: "1724000300117",
    category: "Notifications",
    labels: ["comfort"],
    config: {
      id: "1724000300117",
      alias: "Heads-up on the phone",
      description: "",
      mode: "queued",
      // HA counts the triggers of a list like any other: this is the first and the second
      triggers: [
        {
          triggers: [
            {
              trigger: "calendar",
              entity_id: "calendar.family",
              event: "start",
              offset: "-00:15:00",
            },
            { trigger: "persistent_notification", update_type: ["added"] },
          ],
        },
        {
          trigger: "geo_location",
          source: "usgs_earthquakes_feed",
          zone: "zone.home",
          event: "enter",
        },
      ],
      conditions: [],
      actions: [{ action: "notify.notify", data: { message: "There is something new at home" } }],
    },
  },
];

/** Still uses a motion sensor and a lamp that were removed from HA: the check-up reports it. */
const BROKEN: DemoEntity[] = [
  {
    entityId: "automation.hallway_light_at_night",
    name: "Hallway light at night",
    state: "on",
    platform: "automation",
    uniqueId: "1712000000001",
    category: "House/Entrance",
    areaId: "hallway",
    labels: ["lights"],
    attributes: { last_triggered: daysAgo(40) },
    config: {
      id: "1712000000001",
      alias: "Hallway light at night",
      description: "",
      mode: "restart",
      triggers: [{ trigger: "state", entity_id: "binary_sensor.hallway_motion", to: "on" }],
      conditions: [{ condition: "sun", after: "sunset" }],
      actions: [
        {
          action: "light.turn_on",
          target: { entity_id: "light.hallway_ceiling_old" },
          data: { brightness_pct: 20 },
        },
        { delay: duration({ minutes: 2 }) },
        { action: "light.turn_off", target: { entity_id: "light.hallway_ceiling_old" } },
      ],
    },
  },
];

const SCRIPTS: DemoEntity[] = [
  {
    entityId: "script.terrace_evening_mood",
    name: "Terrace evening mood",
    state: "off",
    platform: "script",
    uniqueId: "terrace_evening_mood",
    category: "House/Terrace",
    areaId: "terrace",
    labels: ["lights", "comfort"],
    config: {
      alias: "Terrace evening mood",
      description: "Warm light, garden paths on, awning out.",
      mode: "single",
      sequence: [
        {
          action: "light.turn_on",
          target: { entity_id: "light.terrace" },
          // A formula the flow reads as words: "Wert von Terrace brightness at night" (0.17 #7)
          data: { brightness_pct: "{{ states('input_number.terrace_brightness') | float }}" },
        },
        { action: "light.turn_on", target: { entity_id: "light.garden_paths" } },
        { delay: duration({ minutes: 0, seconds: 2 }) },
        { action: "cover.open_cover", target: { entity_id: "cover.awning" } },
      ],
    },
  },
  {
    entityId: "script.all_off",
    name: "Everything off",
    state: "off",
    platform: "script",
    uniqueId: "all_off",
    category: "House",
    labels: ["lights"],
    config: {
      alias: "Everything off",
      mode: "single",
      sequence: [
        { action: "light.turn_off", target: { entity_id: "light.terrace" } },
        { action: "light.turn_off", target: { entity_id: "light.garden_paths" } },
        { action: "light.turn_off", target: { entity_id: "light.living_room" } },
        // Everything with the label "Lights", also lights added later
        { action: "light.turn_off", target: { label_id: "lights" } },
        // The whole ground floor, but the hallway stays lit for the way to bed
        {
          action: "light.turn_off",
          target: { floor_id: "ground_floor", exclude: { area_id: "hallway" } },
        },
      ],
    },
  },
  {
    entityId: "script.good_night",
    name: "Good night",
    state: "off",
    platform: "script",
    uniqueId: "good_night",
    category: "Routines",
    labels: ["comfort"],
    config: {
      alias: "Good night",
      mode: "single",
      sequence: [
        { action: "script.turn_on", target: { entity_id: "script.all_off" } },
        {
          if: [{ condition: "state", entity_id: "input_boolean.guest_mode", state: "off" }],
          then: [
            {
              action: "alarm_control_panel.alarm_arm_away",
              target: { entity_id: "alarm_control_panel.home" },
            },
          ],
          else: [
            { action: "notify.notify", data: { message: "Guest mode is on, alarm stays off" } },
          ],
        },
      ],
    },
  },
];

const SCENES: DemoEntity[] = [
  {
    entityId: "scene.terrace_barbecue",
    name: "Terrace barbecue",
    state: "2026-11-18T19:02:11+00:00",
    platform: "homeassistant",
    uniqueId: "1723912200457",
    category: "House/Terrace",
    areaId: "terrace",
    labels: ["lights"],
    attributes: { entity_id: ["light.terrace", "light.garden_paths", "cover.awning"] },
    config: {
      id: "1723912200457",
      name: "Terrace barbecue",
      entities: {
        "light.terrace": {
          state: "on",
          brightness: 153,
          color_mode: "color_temp",
          color_temp_kelvin: 2700,
          effect: "candle",
          friendly_name: "Terrace light",
          supported_color_modes: ["color_temp", "hs"],
        },
        "light.garden_paths": { state: "on", brightness: 204, friendly_name: "Garden path lights" },
        "cover.awning": { state: "open", current_position: 100, friendly_name: "Awning" },
      },
      metadata: {},
    },
  },
  {
    entityId: "scene.nobody_home",
    name: "Nobody home",
    state: "2026-11-20T08:12:40+00:00",
    platform: "homeassistant",
    uniqueId: "1723912288101",
    category: "Security",
    labels: ["security"],
    attributes: {
      entity_id: ["light.terrace", "light.garden_paths", "switch.wallbox", "climate.bathroom"],
    },
    config: {
      id: "1723912288101",
      name: "Nobody home",
      entities: {
        "light.terrace": "off",
        "light.garden_paths": "off",
        "switch.wallbox": "off",
        "climate.bathroom": { state: "heat", temperature: 17 },
      },
    },
  },
  {
    entityId: "scene.cozy_evening",
    name: "Cozy evening",
    state: "2026-11-19T18:30:05+00:00",
    platform: "homeassistant",
    uniqueId: "1723912301777",
    category: "House",
    areaId: "living_room",
    labels: ["lights", "comfort"],
    attributes: { entity_id: ["light.living_room", "light.living_room_floor_lamp"] },
    config: {
      id: "1723912301777",
      name: "Cozy evening",
      entities: {
        "light.living_room": { state: "off", friendly_name: "Living room light" },
        "light.living_room_floor_lamp": {
          state: "on",
          brightness: 64,
          color_mode: "color_temp",
          color_temp_kelvin: 2700,
          friendly_name: "Floor lamp",
        },
      },
      metadata: {
        "light.living_room": { entity_only: true },
        "light.living_room_floor_lamp": { entity_only: true },
      },
    },
  },
  // A scene of an integration (like Hue): HA keeps it; nothing to copy, delete or edit here (0.16.3)
  {
    entityId: "scene.living_room_relax",
    name: "Living room Relax",
    state: "2026-11-17T20:15:00+00:00",
    platform: "hue",
    uniqueId: "hue-scene-3f2a9c1e",
    areaId: "living_room",
    attributes: { entity_id: ["light.living_room", "light.living_room_floor_lamp"] },
  },
];

/**
 * Old-style categories as many homes have them: nesting faked with dashes, and a near-duplicate.
 * They give the tidy-up assistant something to propose.
 */
const LEGACY: DemoEntity[] = [
  {
    entityId: "automation.office_heating_in_the_morning",
    name: "Office heating in the morning",
    state: "on",
    platform: "automation",
    uniqueId: "1700100000001",
    category: "Office - Heating",
    labels: ["comfort"],
    config: {
      id: "1700100000001",
      alias: "Office heating in the morning",
      description: "",
      mode: "single",
      triggers: [{ trigger: "time", at: "07:00:00" }],
      conditions: [{ condition: "time", weekday: ["mon", "tue", "wed", "thu", "fri"] }],
      actions: [
        {
          action: "climate.set_temperature",
          target: { entity_id: "climate.bathroom" },
          data: { temperature: 21 },
        },
      ],
    },
  },
  {
    entityId: "automation.office_lights_on_presence",
    name: "Office lights on presence",
    state: "on",
    platform: "automation",
    uniqueId: "1700100000002",
    category: "Office - Lights",
    labels: ["lights"],
    config: {
      id: "1700100000002",
      alias: "Office lights on presence",
      description: "",
      mode: "restart",
      triggers: [{ trigger: "state", entity_id: "binary_sensor.anyone_home", to: "on" }],
      conditions: [],
      actions: [{ action: "light.turn_on", target: { entity_id: "light.living_room" } }],
    },
  },
  {
    entityId: "input_number.office_target_temperature",
    name: "Office target temperature",
    state: "21",
    platform: "input_number",
    uniqueId: "office_target_temperature",
    category: "Office-Heating",
    labels: ["comfort"],
    attributes: { min: 15, max: 25, step: 0.5, unit_of_measurement: "°C" },
  },
  {
    entityId: "script.morning_routine",
    name: "Morning routine",
    state: "off",
    platform: "script",
    uniqueId: "morning_routine",
    category: "Routine",
    labels: ["comfort"],
    config: {
      alias: "Morning routine",
      mode: "single",
      sequence: [
        { action: "light.turn_on", target: { entity_id: "light.living_room" } },
        { delay: duration({ minutes: 10 }) },
        { action: "light.turn_off", target: { entity_id: "light.living_room" } },
      ],
    },
  },
];

/** Extras of the demo schedules (HA keeps them per block and shows them while the block runs). */
const COMFORT = { mode: "Comfort", temperature: 21.5 };
const HOME_OFFICE = { mode: "Home office", temperature: 20.5 };
const WORKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday"];

/** A week where the same block stands on several days. */
function scheduleWeek(spec: [string[], string, string, Record<string, unknown>?][]) {
  const days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

  return Object.fromEntries(
    days.map((day) => [
      day,
      spec
        .filter(([on]) => on.includes(day))
        .map(([, from, to, data]) => ({ from, to, ...(data ? { data } : {}) })),
    ]),
  );
}

const HELPERS: DemoEntity[] = [
  {
    // Mo–Fr in the morning, Wednesday home office, Friday evening over midnight into Saturday
    entityId: "schedule.heating_living_room",
    name: "Heating plan living room",
    state: "off",
    platform: "schedule",
    uniqueId: "heating_living_room",
    category: "Climate/Heating",
    areaId: "living_room",
    labels: ["comfort"],
    scheduleWeek: scheduleWeek([
      [WORKDAYS, "06:00:00", "08:00:00", COMFORT],
      [["wednesday"], "08:00:00", "16:30:00", HOME_OFFICE],
      [["monday", "tuesday", "wednesday", "thursday"], "16:30:00", "22:00:00", COMFORT],
      [["friday"], "16:30:00", "24:00:00", COMFORT],
      [["saturday"], "00:00:00", "01:00:00", COMFORT],
      [["saturday"], "08:00:00", "23:00:00", COMFORT],
      [["sunday"], "08:00:00", "22:00:00", COMFORT],
    ]),
  },
  {
    // Without extras: Mo–Fr, the weekend, and every evening
    entityId: "schedule.heating_bathroom",
    name: "Heating plan bathroom",
    state: "off",
    platform: "schedule",
    uniqueId: "heating_bathroom",
    category: "Climate/Heating",
    labels: ["comfort"],
    scheduleWeek: scheduleWeek([
      [WORKDAYS, "05:45:00", "07:00:00"],
      [["saturday", "sunday"], "07:30:00", "09:30:00"],
      [[...WORKDAYS, "saturday", "sunday"], "20:00:00", "21:00:00"],
    ]),
  },
  {
    entityId: "schedule.heating_home_office",
    name: "Heating plan home office",
    state: "off",
    platform: "schedule",
    uniqueId: "heating_home_office",
    category: "Climate/Heating",
    scheduleWeek: scheduleWeek([[["tuesday", "wednesday", "thursday"], "08:00:00", "17:00:00"]]),
  },
  {
    entityId: "input_number.terrace_brightness",
    name: "Terrace brightness at night",
    state: "70",
    platform: "input_number",
    uniqueId: "terrace_brightness",
    category: "House/Terrace",
    areaId: "terrace",
    labels: ["lights"],
    attributes: { min: 10, max: 100, step: 5, unit_of_measurement: "%" },
  },
  {
    entityId: "input_text.welcome_message",
    name: "Welcome message",
    state: "Welcome home",
    platform: "input_text",
    uniqueId: "welcome_message",
    category: "House",
    labels: ["comfort"],
    attributes: { min: 0, max: 100, mode: "text" },
  },
  {
    entityId: "input_boolean.guest_mode",
    name: "Guest mode",
    state: "off",
    platform: "input_boolean",
    uniqueId: "guest_mode",
    category: "House",
    labels: ["comfort"],
  },
  {
    entityId: "timer.terrace_light_delay",
    name: "Terrace light delay",
    state: "idle",
    platform: "timer",
    uniqueId: "terrace_light_delay",
    category: "House/Terrace",
    areaId: "terrace",
    labels: ["lights"],
    attributes: { duration: "0:05:00" },
  },
  {
    entityId: "input_select.washing_machine_status",
    name: "Washing machine status",
    state: "Off",
    platform: "input_select",
    uniqueId: "washing_machine_status",
    category: "Notifications",
    labels: ["comfort"],
    attributes: { options: ["Off", "Running", "Done"] },
  },
  {
    entityId: "counter.solar_surplus_days",
    name: "Days with solar surplus",
    state: "23",
    platform: "counter",
    uniqueId: "solar_surplus_days",
    category: "Energy/Solar",
    labels: ["energy"],
    attributes: { initial: 0, step: 1 },
  },
  {
    entityId: "input_datetime.wake_up_time",
    name: "Wake-up time",
    state: "06:30:00",
    platform: "input_datetime",
    uniqueId: "wake_up_time",
    category: "Routine",
    labels: ["comfort"],
    attributes: { has_date: false, has_time: true },
  },
  {
    entityId: "input_button.reset_alarm",
    name: "Reset alarm",
    state: "2026-11-12T21:04:00+00:00",
    platform: "input_button",
    uniqueId: "reset_alarm",
    category: "Security",
    labels: ["security"],
  },
  {
    // A template helper: HA's config entry ID is also the entity's unique ID
    entityId: "sensor.solar_surplus",
    name: "Solar surplus",
    state: "1840",
    platform: "template",
    uniqueId: TEMPLATE_ENTRY.solarSurplus,
    configEntryId: TEMPLATE_ENTRY.solarSurplus,
    category: "Energy/Solar",
    labels: ["energy"],
    attributes: { unit_of_measurement: "W", device_class: "power", state_class: "measurement" },
    templateOptions: {
      name: "Solar surplus",
      state:
        "{{ states('sensor.solar_power') | float - states('sensor.house_consumption') | float }}",
      device_class: "power",
      state_class: "measurement",
      unit_of_measurement: "W",
    },
  },
  {
    entityId: "binary_sensor.terrace_too_cold",
    name: "Terrace too cold",
    state: "on",
    platform: "template",
    uniqueId: TEMPLATE_ENTRY.terraceTooCold,
    configEntryId: TEMPLATE_ENTRY.terraceTooCold,
    category: "Climate",
    attributes: { device_class: "cold" },
    templateOptions: {
      name: "Terrace too cold",
      state: "{{ states('sensor.terrace_motion_temperature') | float < 15 }}",
      device_class: "cold",
    },
  },
  {
    // A template switch: HomeAce Studio shows it, HA changes it
    entityId: "switch.wallbox_charging",
    name: "Wallbox charging",
    state: "off",
    platform: "template",
    uniqueId: TEMPLATE_ENTRY.wallboxCharging,
    configEntryId: TEMPLATE_ENTRY.wallboxCharging,
    category: "Energy",
    templateOptions: {
      name: "Wallbox charging",
      value_template: "{{ is_state('switch.wallbox', 'on') }}",
      turn_on: [{ action: "switch.turn_on", target: { entity_id: "switch.wallbox" } }],
      turn_off: [{ action: "switch.turn_off", target: { entity_id: "switch.wallbox" } }],
    },
  },
  {
    // A group helper: HA's config entry ID is also the entity's unique ID
    entityId: "light.outdoor_lights",
    name: "Outdoor lights",
    state: "off",
    platform: "group",
    uniqueId: "01DEMOGROUPOUTDOORLIGHTS00",
    configEntryId: "01DEMOGROUPOUTDOORLIGHTS00",
    category: "House/Garden",
    labels: ["lights"],
    attributes: { entity_id: ["light.terrace", "light.garden_paths"] },
  },
];

/**
 * An invented home for demo mode: a few rooms, nested folders, flows with all common block types.
 * No real data; safe for screenshots in the public repo.
 */
export function createDemoHome(now = Date.now()): DemoHome {
  return {
    traces: createDemoTraces(now),
    areas: [
      { area_id: "living_room", name: "Living room", icon: null },
      { area_id: "terrace", name: "Terrace", icon: null },
      { area_id: "garden", name: "Garden", icon: null },
      { area_id: "hallway", name: "Hallway", icon: null },
      { area_id: "bathroom", name: "Bathroom", icon: null },
      { area_id: "garage", name: "Garage", icon: null },
    ]
      .map((area): HaArea => ({ ...area, floor_id: SORTING_AREA_FLOORS[area.area_id] ?? null }))
      .concat(SORTING_AREAS),
    floors: [
      { floor_id: "upstairs", name: "Upstairs", icon: null, level: 1 },
      { floor_id: "ground_floor", name: "Ground floor", icon: null, level: 0 },
      ...SORTING_FLOORS,
    ],
    tags: [
      { id: "demo-tag-door", name: "Front door" },
      { id: "demo-tag-desk", name: "Desk" },
    ],
    labels: [
      { label_id: "lights", name: "Lights", icon: null, color: "amber" },
      { label_id: "weather", name: "Weather", icon: null, color: "light-blue" },
      { label_id: "water", name: "Water", icon: null, color: "blue" },
      { label_id: "energy", name: "Energy", icon: null, color: "green" },
      { label_id: "security", name: "Security", icon: null, color: "red" },
      { label_id: "comfort", name: "Comfort", icon: null, color: "teal" },
    ],
    entities: structuredClone([
      ...DEVICES.map(inEntityFolder),
      ...DEMO_EVENT_DEVICES,
      DEMO_PHONE,
      ...AUTOMATIONS,
      DEMO_DEVICE_AUTOMATION,
      ...SCRIPTS,
      DEMO_DEVICE_SCRIPT,
      ...SCENES,
      ...HELPERS,
      ...LEGACY,
      ...BROKEN,
      ...SORTING_ENTITIES,
    ]),
    helperConfigEntries: [],
    integrations: structuredClone(SORTING_INTEGRATIONS),
    services: structuredClone(SERVICES),
    triggers: structuredClone(DEMO_TRIGGERS),
    conditions: structuredClone(DEMO_CONDITIONS),
    translations: Object.fromEntries(
      STATE_LANGUAGES.map((language) => [language, translationsIn(language)]),
    ),
    overlay: {
      folderColors: {
        House: "#c9862f",
        "House/Garden": "#76a43a",
        Energy: "#2f9b68",
        Climate: "#3a80c2",
        Security: "#c64a4a",
        Notifications: "#8a63d2",
        Routines: "#d0659b",
      },
      favorites: ["automation.terrace_light_on_motion", "script.good_night"],
      notes: {
        "automation.terrace_light_on_motion":
          "Brightness could come from the helper. In summer maybe only after 9 pm.",
      },
    },
  };
}
