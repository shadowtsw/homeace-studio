import type { HaPlatformDescription } from "../editor/catalog.mapper";
import type { HaTranslations } from "../ha/ha.types";

/**
 * The kinds of triggers and conditions the demo home has, as HA describes them
 * (`trigger_platforms/subscribe`, `condition_platforms/subscribe`), with HA's own words. A few of
 * each sort: with a target, with an offset, with options to pick from, and MQTT.
 */

type Descriptions = Record<string, HaPlatformDescription>;

const FOR = {
  required: true,
  default: "00:00:00",
  selector: { duration: { enable_second: true } },
};

const OFFSET = {
  required: true,
  default: { days: 0, hours: 0, minutes: 0, seconds: 0 },
  selector: { duration: { mode: "offset", enable_day: true, enable_second: true } },
};

const LIGHT_TARGET = { entity: [{ domain: ["light"] }] };
const SWITCH_TARGET = { entity: [{ domain: ["switch"] }, { domain: ["input_boolean"] }] };
const EVENT_TARGET = { entity: [{ domain: ["event"] }] };

function changes(target: unknown): HaPlatformDescription {
  const behavior = {
    required: true,
    default: "each",
    selector: { automation_behavior: { mode: "trigger" } },
  };

  return { target, fields: { behavior, for: FOR } };
}

function holds(target: unknown): HaPlatformDescription {
  const behavior = {
    required: true,
    default: "any",
    selector: { automation_behavior: { mode: "condition" } },
  };

  return { target, fields: { behavior, for: FOR } };
}

export const DEMO_TRIGGERS: Descriptions = {
  "light.turned_on": changes(LIGHT_TARGET),
  "light.turned_off": changes(LIGHT_TARGET),
  "switch.turned_on": changes(SWITCH_TARGET),
  "switch.turned_off": changes(SWITCH_TARGET),
  // As HA's `components/event/triggers.yaml` (HA 2026.4 on): which kinds of event, by the target's list
  "event.received": {
    target: EVENT_TARGET,
    fields: {
      event_type: {
        required: true,
        selector: {
          state: {
            attribute: "event_type",
            hide_states: ["unavailable", "unknown"],
            multiple: true,
          },
        },
      },
    },
  },
  "sun.sunset": { fields: { offset: OFFSET } },
  "sun.sunrise": { fields: { offset: OFFSET } },
  "sun.dusk": {
    fields: {
      type: {
        required: true,
        default: "civil",
        selector: {
          select: {
            options: ["civil", "nautical", "astronomical"],
            translation_key: "twilight_type",
          },
        },
      },
      offset: OFFSET,
    },
  },
  mqtt: {
    fields: {
      payload: { selector: { text: {} } },
      topic: { required: true, selector: { text: {} } },
    },
  },
};

export const DEMO_CONDITIONS: Descriptions = {
  "light.is_on": holds(LIGHT_TARGET),
  "light.is_off": holds(LIGHT_TARGET),
  "switch.is_on": holds(SWITCH_TARGET),
  "switch.is_off": holds(SWITCH_TARGET),
};

type Words = {
  /** Names by key ("light.turned_on"). */
  triggers: Record<string, string>;
  conditions: Record<string, string>;
  /** Names of the fields, the same in every kind that has them. */
  fields: Record<string, string>;
  passesIf: string;
  twilight: Record<string, string>;
};

const ENGLISH: Words = {
  triggers: {
    "light.turned_on": "Light turned on",
    "light.turned_off": "Light turned off",
    "switch.turned_on": "Switch turned on",
    "switch.turned_off": "Switch turned off",
    "event.received": "Event received",
    "sun.sunset": "Sunset",
    "sun.sunrise": "Sunrise",
    "sun.dusk": "Dusk",
    "mqtt._": "MQTT message received",
  },
  conditions: {
    "light.is_on": "Light is on",
    "light.is_off": "Light is off",
    "switch.is_on": "Switch is on",
    "switch.is_off": "Switch is off",
  },
  fields: {
    behavior: "Trigger when",
    for: "For at least",
    offset: "Offset",
    type: "Twilight type",
    topic: "Topic",
    payload: "Payload",
    event_type: "Event type",
  },
  passesIf: "Condition passes if",
  twilight: { civil: "Civil", nautical: "Nautical", astronomical: "Astronomical" },
};

const GERMAN: Words = {
  triggers: {
    "light.turned_on": "Leuchte eingeschaltet",
    "light.turned_off": "Leuchte ausgeschaltet",
    "switch.turned_on": "Schalter eingeschaltet",
    "switch.turned_off": "Schalter ausgeschaltet",
    "event.received": "Ereignis empfangen",
    "sun.sunset": "Sonnenuntergang",
    "sun.sunrise": "Sonnenaufgang",
    "sun.dusk": "Abenddämmerung",
    "mqtt._": "MQTT-Nachricht empfangen",
  },
  conditions: {
    "light.is_on": "Leuchte eingeschaltet",
    "light.is_off": "Leuchte ausgeschaltet",
    "switch.is_on": "Schalter eingeschaltet",
    "switch.is_off": "Schalter ausgeschaltet",
  },
  fields: {
    behavior: "Auslösen, sobald",
    for: "Für mindestens",
    offset: "Versatz",
    type: "Dämmerungstyp",
    topic: "Topic",
    payload: "Payload",
    event_type: "Ereignistyp",
  },
  passesIf: "Bedingung erfüllt, wenn",
  twilight: { civil: "Bürgerlich", nautical: "Nautisch", astronomical: "Astronomisch" },
};

/** The names of the kinds and of all their fields, as `frontend/get_translations` delivers them. */
function keysOf({
  category,
  names,
  fields,
}: {
  category: string;
  names: Record<string, string>;
  fields: Record<string, string>;
}): HaTranslations {
  const entries = Object.entries(names).flatMap(([key, name]): [string, string][] => {
    const [domain, kind] = key.split(".");
    const prefix = `component.${domain}.${category}.${kind}`;
    const fieldNames = Object.entries(fields).map(([field, text]): [string, string] => [
      `${prefix}.fields.${field}.name`,
      text,
    ]);

    return [[`${prefix}.name`, name], ...fieldNames];
  });

  return Object.fromEntries(entries);
}

/** HA's texts for these kinds in one language; English where the demo has no other. */
export function demoBlockTexts(
  language: string,
): Record<"triggers" | "conditions" | "selector", HaTranslations> {
  const words = language === "de" ? GERMAN : ENGLISH;
  const twilight = Object.entries(words.twilight).map(([value, text]) => [
    `component.sun.selector.twilight_type.options.${value}`,
    text,
  ]);

  return {
    triggers: keysOf({ category: "triggers", names: words.triggers, fields: words.fields }),
    conditions: keysOf({
      category: "conditions",
      names: words.conditions,
      fields: { ...words.fields, behavior: words.passesIf },
    }),
    selector: Object.fromEntries(twilight) as HaTranslations,
  };
}
