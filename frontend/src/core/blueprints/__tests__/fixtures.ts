// Copied from core/blueprints/__tests__/fixtures.ts by scripts/sync-core.mjs. Edit it there and run the script.
import type { HomeFacts } from "../form/formModel";
import type { EntityFacts } from "../import/selectors";

/** A blueprint as the YAML parser hands it over: every `!input name` as `{ "!input": "name" }`. */
export function motionLight() {
  return {
    blueprint: {
      name: "Motion light",
      description: "Turns a light on when motion is seen.",
      domain: "automation",
      author: "Someone",
      source_url: "https://example.com/motion_light.yaml",
      homeassistant: { min_version: "2024.6.0" },
      input: {
        motion: {
          name: "Motion sensor",
          selector: { entity: { filter: [{ domain: "binary_sensor", device_class: "motion" }] } },
        },
        light: { name: "Light", selector: { target: { entity: [{ domain: "light" }] } } },
        timing: {
          name: "Timing",
          collapsed: true,
          input: {
            wait: { name: "Wait", default: 120, selector: { number: { min: 0, max: 3600 } } },
            lux_limit: {
              name: "Lux limit",
              default: 30,
              selector: { number: { min: 0, max: 1000 } },
            },
          },
        },
        extra: { name: "Extra steps", default: [], selector: { action: {} } },
      },
    },
    mode: "restart",
    variables: { lux_limit: { "!input": "lux_limit" } },
    triggers: [{ trigger: "state", entity_id: { "!input": "motion" }, to: "on" }],
    conditions: [
      {
        condition: "template",
        value_template: "{{ states('sensor.lux') | float(0) < lux_limit }}",
      },
    ],
    actions: [
      { action: "light.turn_on", target: { "!input": "light" } },
      { wait_for_trigger: [{ trigger: "state", entity_id: { "!input": "motion" }, to: "off" }] },
      { delay: { "!input": "wait" } },
      { action: "light.turn_off", target: { "!input": "light" } },
      { sequence: { "!input": "extra" } },
    ],
  };
}

/** An automation like the demo's "Terrace light on motion". */
export function terraceLight() {
  return {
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
      { delay: "00:05:00" },
      { action: "light.turn_off", target: { entity_id: "light.terrace" } },
    ],
  };
}

const entity = (
  entityId: string,
  deviceClass: string | null,
  areaId: string | null,
  deviceId: string | null = null,
): EntityFacts => ({ entityId, deviceClass, integration: "demo", deviceId, areaId });

export const HALL_MOTION = entity("binary_sensor.hall_motion", "motion", "hall", "device_motion");

export function home(): HomeFacts {
  return {
    entities: [
      HALL_MOTION,
      entity("binary_sensor.hall_door", "door", "hall"),
      entity("light.hall", null, "hall"),
      entity("light.kitchen", null, "kitchen"),
      entity("input_number.lux_limit", null, null),
    ],
    devices: [
      {
        id: "device_motion",
        manufacturer: "IKEA",
        model: "E1745",
        modelId: null,
        integrations: ["zha"],
        entities: [HALL_MOTION],
        areaId: "hall",
      },
    ],
    areaIds: ["hall", "kitchen"],
  };
}
