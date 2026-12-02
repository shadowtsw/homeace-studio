import type { HaTranslations } from "../ha/ha.types";
import type { DemoEntity } from "./demo-home";
import { deviceIdOf, registryIdOf } from "./demo-ids";

/**
 * Device triggers, conditions and actions in the demo home, and HA's words for them
 * (`frontend/get_translations`, category `device_automation`), copied from HA for lights and phones.
 */

type Words = Record<string, Record<string, Record<string, string>>>;

const ENGLISH: Words = {
  light: {
    action_type: {
      brightness_decrease: "Decrease {entity_name} brightness",
      brightness_increase: "Increase {entity_name} brightness",
      flash: "Flash {entity_name}",
      toggle: "Toggle {entity_name}",
      turn_off: "Turn off {entity_name}",
      turn_on: "Turn on {entity_name}",
    },
    condition_type: { is_off: "{entity_name} is off", is_on: "{entity_name} is on" },
    extra_fields: { brightness_pct: "Brightness", flash: "Flash", for: "Duration" },
    trigger_type: {
      changed_states: "{entity_name} turned on or off",
      turned_off: "{entity_name} turned off",
      turned_on: "{entity_name} turned on",
    },
  },
  mobile_app: {
    action_type: { notify: "Send a notification" },
    extra_fields: { message: "Message", title: "Title" },
  },
};

const GERMAN: Words = {
  light: {
    action_type: {
      brightness_decrease: "Helligkeit von {entity_name} verringern",
      brightness_increase: "Helligkeit von {entity_name} erhöhen",
      flash: "{entity_name} blinken lassen",
      toggle: "{entity_name} umschalten",
      turn_off: "{entity_name} ausschalten",
      turn_on: "{entity_name} einschalten",
    },
    condition_type: {
      is_off: "Wenn {entity_name} ausgeschaltet ist",
      is_on: "Wenn {entity_name} eingeschaltet ist",
    },
    extra_fields: { brightness_pct: "Helligkeit", flash: "Blinken", for: "Dauer" },
    trigger_type: {
      changed_states: "Sobald {entity_name} ein- oder ausgeschaltet wird",
      turned_off: "Sobald {entity_name} ausgeschaltet wird",
      turned_on: "Sobald {entity_name} eingeschaltet wird",
    },
  },
  mobile_app: {
    action_type: { notify: "Eine Benachrichtigung senden" },
    extra_fields: { message: "Nachricht", title: "Titel" },
  },
};

/** HA's flat keys: "component.light.device_automation.action_type.turn_on". */
export function deviceBlockTexts(language: string): HaTranslations {
  const words = language === "de" ? GERMAN : ENGLISH;
  const keys = Object.entries(words).flatMap(([domain, kinds]) =>
    Object.entries(kinds).flatMap(([kind, texts]) =>
      Object.entries(texts).map(([key, text]): [string, string] => [
        `component.${domain}.device_automation.${kind}.${key}`,
        text,
      ]),
    ),
  );

  return Object.fromEntries(keys);
}

const CEILING_LIGHT = deviceIdOf({ name: "Ceiling light" });
const FLOOR_LAMP = deviceIdOf({ name: "Floor lamp" });
const PHONE = deviceIdOf({ name: "Pixel 8" });
/** The phone's notifications answer with these, and the wait listens for them. */
const CONFIRM = "CONFIRM_{{ context.id }}";
const DISMISS = "DISMISS_{{ context.id }}";

/** A phone of the mobile app: it can be sent notifications. */
export const DEMO_PHONE: DemoEntity = {
  entityId: "device_tracker.pixel_8",
  name: "Pixel 8",
  state: "home",
  platform: "mobile_app",
  attributes: { source_type: "gps" },
  device: "Pixel 8",
};

/** One of each: a device trigger, a device condition and a device action. */
export const DEMO_DEVICE_AUTOMATION: DemoEntity = {
  entityId: "automation.floor_lamp_follows_the_ceiling_light",
  name: "Floor lamp follows the ceiling light",
  state: "on",
  platform: "automation",
  uniqueId: "1724000300118",
  category: "House",
  areaId: "living_room",
  labels: ["lights"],
  config: {
    id: "1724000300118",
    alias: "Floor lamp follows the ceiling light",
    description: "",
    mode: "single",
    triggers: [
      {
        trigger: "device",
        device_id: CEILING_LIGHT,
        domain: "light",
        entity_id: registryIdOf("light.living_room"),
        type: "turned_on",
        for: { hours: 0, minutes: 0, seconds: 5 },
        metadata: { secondary: false },
      },
    ],
    // Older versions of HA wrote the entity ID where newer ones write the registry ID
    conditions: [
      {
        condition: "device",
        device_id: FLOOR_LAMP,
        domain: "light",
        entity_id: "light.living_room_floor_lamp",
        type: "is_off",
      },
    ],
    actions: [
      {
        device_id: FLOOR_LAMP,
        domain: "light",
        entity_id: registryIdOf("light.living_room_floor_lamp"),
        type: "turn_on",
        brightness_pct: 60,
      },
    ],
  },
};

/** Like HA's own blueprint "Confirmable Notification", written out. */
export const DEMO_DEVICE_SCRIPT: DemoEntity = {
  entityId: "script.confirmable_notification",
  name: "Confirmable notification",
  state: "off",
  platform: "script",
  uniqueId: "confirmable_notification",
  category: "Routines",
  labels: ["comfort"],
  config: {
    alias: "Confirmable notification",
    description: "Asks on the phone whether the living room lights may go off.",
    mode: "restart",
    sequence: [
      {
        alias: "Send notification",
        device_id: PHONE,
        domain: "mobile_app",
        type: "notify",
        title: "Lights still on",
        message: "Switch off the living room lights?",
        data: {
          actions: [
            { action: CONFIRM, title: "Switch off" },
            { action: DISMISS, title: "Leave on" },
          ],
        },
      },
      {
        alias: "Awaiting response",
        wait_for_trigger: [
          {
            trigger: "event",
            event_type: "mobile_app_notification_action",
            event_data: { action: CONFIRM },
          },
          {
            trigger: "event",
            event_type: "mobile_app_notification_action",
            event_data: { action: DISMISS },
          },
        ],
        timeout: "00:10:00",
        continue_on_timeout: false,
      },
      {
        if: [
          {
            condition: "template",
            value_template: "{{ wait.trigger.event.data.action.startswith('CONFIRM') }}",
          },
        ],
        then: [{ action: "light.turn_off", target: { area_id: "living_room" } }],
      },
    ],
  },
};
