import type { DemoEntity, DemoEventRow } from "./demo-home";

/**
 * Two remotes that send more than the kind of an event (0.17.0, Fund 18), like Zigbee2MQTT splits
 * their actions: a dimmer with four buttons (`button`) and a dial (`direction` and `speed`), each
 * with what HA's history keeps of the last days. No brand: the rule in the app names none either.
 */
const DIMMER_TYPES = ["press", "hold", "press_release", "hold_release"];
const DIAL_TYPES = ["dial_rotate", "press_release", "hold"];

const LIVING_ROOM_DIMMER = { device: "Living room dimmer", areaId: "living_room" };
const LIVING_ROOM_DIAL = { device: "Living room dial", areaId: "living_room" };

/** Minutes between two presses in the made-up history: spread over the last nine days. */
const STEP_MINUTES = 173;

type Press = { types: string[]; values: Record<string, string>; times: number };

/** One press of a button is two events: the press and its release, a moment apart. */
function eventRows(presses: Press[]): DemoEventRow[] {
  const rows: DemoEventRow[] = [];
  let minutesAgo = 12;
  for (const { types, values, times } of presses) {
    for (let index = 0; index < times; index += 1) {
      types.forEach((eventType, step) => {
        rows.push({ minutesAgo: minutesAgo - step * 0.01, eventType, values });
      });
      minutesAgo += STEP_MINUTES;
    }
  }

  return rows;
}

const pressAndRelease = (button: string, times: number): Press => ({
  types: ["press", "press_release"],
  values: { button },
  times,
});
const holdAndRelease = (button: string, times: number): Press => ({
  types: ["hold", "hold_release"],
  values: { button },
  times,
});
const turn = (direction: string, speed: string, times: number): Press => ({
  types: ["dial_rotate"],
  values: { direction, speed },
  times,
});

export const DEMO_EVENT_DEVICES: DemoEntity[] = [
  {
    entityId: "event.living_room_dimmer_action",
    name: "Living room dimmer Action",
    state: new Date(Date.now() - 12 * 60_000).toISOString(),
    platform: "demo",
    device: LIVING_ROOM_DIMMER.device,
    areaId: LIVING_ROOM_DIMMER.areaId,
    attributes: {
      device_class: "button",
      event_types: DIMMER_TYPES,
      event_type: "press_release",
      button: "on",
    },
    eventHistory: eventRows([
      pressAndRelease("on", 6),
      pressAndRelease("off", 5),
      pressAndRelease("up", 3),
      holdAndRelease("up", 2),
      pressAndRelease("down", 2),
      holdAndRelease("down", 1),
    ]),
  },
  {
    entityId: "event.living_room_dial_action",
    name: "Living room dial Action",
    state: new Date(Date.now() - 40 * 60_000).toISOString(),
    platform: "demo",
    device: LIVING_ROOM_DIAL.device,
    areaId: LIVING_ROOM_DIAL.areaId,
    attributes: {
      device_class: "button",
      event_types: DIAL_TYPES,
      event_type: "dial_rotate",
      direction: "right",
      speed: "step",
    },
    // "hold" never came: the app has nothing to offer for it but what comes next
    eventHistory: eventRows([
      turn("right", "step", 8),
      turn("left", "step", 6),
      turn("right", "fast", 2),
      turn("left", "fast", 1),
      { types: ["press_release"], values: { button: "button_1" }, times: 3 },
      { types: ["press_release"], values: { button: "button_2" }, times: 2 },
    ]),
  },
];
