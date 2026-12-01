import type { HaEntityRegistryEntry, HaState, HaTranslations } from "./ha.types";

/**
 * HA's words for states in one language, by the place HA keeps them at: "sun" (a domain),
 * "binary_sensor.door" (a device class) or "sun.binary_sensor.solar_rising" (an entity of an
 * integration), each with the state → its word. The values of an attribute have a place of their own
 * ("climate:hvac_action").
 */
export type StateWords = Record<string, Record<string, string>>;

/** "component.binary_sensor.entity_component.door.state.on"; "_" stands for the whole domain. */
const COMPONENT_KEY =
  /^component\.([^.]+)\.entity_component\.([^.]+)\.(?:state_attributes\.([^.]+)\.)?state\.(.+)$/;
/** "component.sun.entity.binary_sensor.solar_rising.state.on". */
const ENTITY_KEY =
  /^component\.([^.]+)\.entity\.([^.]+)\.([^.]+)\.(?:state_attributes\.([^.]+)\.)?state\.(.+)$/;
/** "component.climate.entity_component._.state_attributes.fan_mode.name". */
const COMPONENT_ATTRIBUTE =
  /^component\.([^.]+)\.entity_component\.([^.]+)\.state_attributes\.([^.]+)\.name$/;
/** "component.demo.entity.fan.demo.state_attributes.preset_mode.name". */
const ENTITY_ATTRIBUTE =
  /^component\.([^.]+)\.entity\.([^.]+)\.([^.]+)\.state_attributes\.([^.]+)\.name$/;
const WHOLE_DOMAIN = "_";
const SEPARATOR = ".";
const ATTRIBUTE_SEPARATOR = ":";

/** Where a text belongs, and what it is the word for. */
type WordKey = { place: string; key: string };

const placeOf = ({ domain, deviceClass }: { domain: string; deviceClass: string }): string =>
  deviceClass === WHOLE_DOMAIN ? domain : [domain, deviceClass].join(SEPARATOR);

function readStateKey(text: string): WordKey | null {
  const at = (place: string, attribute: string | undefined): string =>
    attribute ? place + ATTRIBUTE_SEPARATOR + attribute : place;

  const component = COMPONENT_KEY.exec(text);
  if (component) {
    const [, domain, deviceClass, attribute, state] = component;
    return { place: at(placeOf({ domain, deviceClass }), attribute), key: state };
  }

  const entity = ENTITY_KEY.exec(text);
  if (entity) {
    const [, platform, domain, translationKey, attribute, state] = entity;
    return { place: at([platform, domain, translationKey].join(SEPARATOR), attribute), key: state };
  }

  return null;
}

function readAttributeKey(text: string): WordKey | null {
  const component = COMPONENT_ATTRIBUTE.exec(text);
  if (component) {
    const [, domain, deviceClass, attribute] = component;
    return { place: placeOf({ domain, deviceClass }), key: attribute };
  }

  const entity = ENTITY_ATTRIBUTE.exec(text);
  if (entity) {
    const [, platform, domain, translationKey, attribute] = entity;
    return { place: [platform, domain, translationKey].join(SEPARATOR), key: attribute };
  }

  return null;
}

/**
 * Picks the words for states out of HA's texts (`frontend/get_translations`, categories
 * "entity_component" and "entity").
 */
export function toStateWords(texts: HaTranslations): StateWords {
  return collect({ texts, read: readStateKey });
}

/** Picks the names of attributes out of the same texts, filed at the same places. */
export function toAttributeNames(texts: HaTranslations): StateWords {
  return collect({ texts, read: readAttributeKey });
}

type CollectOptions = { texts: HaTranslations; read: (text: string) => WordKey | null };

function collect({ texts, read }: CollectOptions): StateWords {
  // Maps: the keys are whatever an integration calls its entities and states
  const words = new Map<string, Map<string, string>>();

  for (const [text, word] of Object.entries(texts)) {
    const found = read(text);
    if (!found) continue;

    const ofPlace = words.get(found.place) ?? new Map<string, string>();
    words.set(found.place, ofPlace.set(found.key, word));
  }

  return Object.fromEntries(
    [...words].map(([place, ofPlace]) => [place, Object.fromEntries(ofPlace)]),
  );
}

export type StatePlacesOptions = {
  entityId: string;
  /** Undefined for an entity without a state (disabled). */
  attributes: HaState["attributes"] | undefined;
  /** None for an entity that exists only as state (YAML without unique_id). */
  registryEntry: Pick<HaEntityRegistryEntry, "platform" | "translation_key"> | null | undefined;
};

/**
 * The places of the words for an entity's states (keys of {@link StateWords}), in the order HA's UI looks
 * at them. The place of its domain comes last and is the same for all, so it is left out.
 *
 * @example statePlacesOf({ entityId: "binary_sensor.door", attributes, registryEntry })
 *   // ["hue.binary_sensor.contact", "binary_sensor.door"]
 */
export function statePlacesOf({
  entityId,
  attributes,
  registryEntry,
}: StatePlacesOptions): string[] {
  const [domain] = entityId.split(SEPARATOR);
  const deviceClass = attributes?.device_class;
  const translationKey = registryEntry?.translation_key;
  const places: string[] = [];

  if (registryEntry && translationKey) {
    places.push([registryEntry.platform, domain, translationKey].join(SEPARATOR));
  }
  if (deviceClass) places.push([domain, deviceClass].join(SEPARATOR));

  return places;
}
