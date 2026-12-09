import type { HaTranslations } from "../../ha/ha.types";

/**
 * HA's own words for a template helper's form, in one language ("HAs Wörter für HAs Dinge"): the
 * fields ("Zustand", "Maßeinheit"), the kinds of its menu, the device classes and the state classes.
 * A word HA lacks is left out; the UI shows the key then.
 */
export type TemplateWords = {
  /** By HA's field name: state, device_class, state_class, unit_of_measurement, device_id … */
  fields: Record<string, string>;
  /** By kind: sensor → "Sensor", binary_sensor → "Binärsensor", switch → "Schalter" … */
  kinds: Record<string, string>;
  deviceClasses: { sensor: Record<string, string>; binary_sensor: Record<string, string> };
  stateClasses: Record<string, string>;
};

/** "component.template.config.step.sensor.data.state" and its section's fields. */
const FIELD_KEY =
  /^component\.template\.config\.step\.([a-z_]+)\.(?:sections\.[a-z_]+\.)?data\.([a-z_]+)$/;
const KIND_KEY = /^component\.template\.config\.step\.user\.menu_options\.([a-z_]+)$/;
const DEVICE_CLASS_KEY =
  /^component\.(sensor|binary_sensor)\.entity_component\.([a-z0-9_]+)\.name$/;
const STATE_CLASS_KEY =
  /^component\.sensor\.entity_component\._\.state_attributes\.state_class\.state\.([a-z_]+)$/;
/** The fields of a sensor name them first; other kinds only add what a sensor lacks. */
const FIRST_KIND = "sensor";
const WHOLE_DOMAIN = "_";

/** Picks the words out of HA's texts (categories "config" and "entity_component"). */
export function templateWordsOf(texts: HaTranslations): TemplateWords {
  const words: TemplateWords = {
    fields: {},
    kinds: {},
    deviceClasses: { sensor: {}, binary_sensor: {} },
    stateClasses: {},
  };
  const fieldsByKind = new Map<string, Record<string, string>>();

  for (const [key, text] of Object.entries(texts)) {
    if (typeof text !== "string") continue;

    const field = FIELD_KEY.exec(key);
    if (field) {
      const [, kind = "", name = ""] = field;
      fieldsByKind.set(kind, { ...fieldsByKind.get(kind), [name]: text });
      continue;
    }
    const kind = KIND_KEY.exec(key);
    if (kind?.[1]) {
      words.kinds[kind[1]] = text;
      continue;
    }
    const deviceClass = DEVICE_CLASS_KEY.exec(key);
    if (deviceClass?.[2] && deviceClass[2] !== WHOLE_DOMAIN) {
      const domain = deviceClass[1] === "sensor" ? "sensor" : "binary_sensor";
      words.deviceClasses[domain][deviceClass[2]] = text;
      continue;
    }
    const stateClass = STATE_CLASS_KEY.exec(key);
    if (stateClass?.[1]) words.stateClasses[stateClass[1]] = text;
  }

  const kinds = [FIRST_KIND, ...[...fieldsByKind.keys()].filter((kind) => kind !== FIRST_KIND)];
  for (const kind of kinds) words.fields = { ...fieldsByKind.get(kind), ...words.fields };

  return words;
}
