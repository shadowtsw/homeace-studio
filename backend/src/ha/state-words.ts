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
const WHOLE_DOMAIN = "_";
const SEPARATOR = ".";
const ATTRIBUTE_SEPARATOR = ":";

type WordKey = { place: string; attribute: string | undefined; state: string };

function readKey(key: string): WordKey | null {
  const component = COMPONENT_KEY.exec(key);
  if (component) {
    const [, domain, deviceClass, attribute, state] = component;
    const place = deviceClass === WHOLE_DOMAIN ? domain : [domain, deviceClass].join(SEPARATOR);

    return { place, attribute, state };
  }

  const entity = ENTITY_KEY.exec(key);
  if (entity) {
    const [, platform, domain, translationKey, attribute, state] = entity;

    return { place: [platform, domain, translationKey].join(SEPARATOR), attribute, state };
  }

  return null;
}

/**
 * Picks the words for states out of HA's texts (`frontend/get_translations`, categories
 * "entity_component" and "entity").
 */
export function toStateWords(texts: HaTranslations): StateWords {
  // Maps: the keys are whatever an integration calls its entities and states
  const words = new Map<string, Map<string, string>>();

  for (const [key, word] of Object.entries(texts)) {
    const found = readKey(key);
    if (!found) continue;

    const { attribute, state } = found;
    const place = attribute ? found.place + ATTRIBUTE_SEPARATOR + attribute : found.place;
    const ofPlace = words.get(place) ?? new Map<string, string>();
    words.set(place, ofPlace.set(state, word));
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
