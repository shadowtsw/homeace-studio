import type { StateSource, StateWords } from "@/types/editor";
import { capitalize } from "@/utils/text";

/** HA's words in the UI language, and where those of each entity are. */
export type StateLookup = {
  words: StateWords;
  /** HA's names of attributes, at the same places as the words for states. */
  attributes: StateWords;
  /** The places of an entity's words, the most specific one first, without that of its domain. */
  placesOf: (entityId: string) => string[];
};

export type StateTextOptions = {
  state: string;
  /** Whose state it is; without it there are only the words all entities share. */
  of?: StateSource;
};

/** Turns a state, or the value of an attribute, into text as people read it. */
export type StateText = (options: StateTextOptions) => string;

export type AttributeTextOptions = { attribute: string; of: StateSource };

/** Turns the name of an attribute into text as people read it ("Lüftermodus" for fan_mode). */
export type AttributeText = (options: AttributeTextOptions) => string;

/** An entity that is not there. HA's words for these are not among those it hands out. */
export const NO_STATES = ["unavailable", "unknown"];

const DOMAIN_SEPARATOR = ".";
const ATTRIBUTE_SEPARATOR = ":";
/** Between words, where several entities call the same state differently. */
const WORD_SEPARATOR = " / ";

/** Where HA may have words for it, in the order it looks: one list per entity (or domain). */
function placesFor({ of, lookup }: { of: StateSource; lookup: StateLookup }): string[][] {
  const { entityIds, domains = [], places = [], attribute } = of;
  const ofEntities = entityIds.map((entityId) => {
    const domain = entityId.split(DOMAIN_SEPARATOR)[0] ?? "";

    return [...lookup.placesOf(entityId), domain];
  });
  const known = [...ofEntities, ...places];
  const lists = known.length > 0 ? known : domains.map((domain) => [domain]);

  if (attribute === undefined) return lists;

  return lists.map((places) => places.map((place) => place + ATTRIBUTE_SEPARATOR + attribute));
}

/** Unchecked, a state called "constructor" would find what every object has. */
function wordAt({ words, place, key }: { words: StateWords; place: string; key: string }) {
  const word: unknown = words[place]?.[key];

  return typeof word === "string" ? word : undefined;
}

export type StateWordOptions = { state: string; of: StateSource; lookup: StateLookup };

/**
 * HA's word for a state, found where HA's own UI looks: at the integration's words for the entity, then at
 * those of its device class, then at those of its domain.
 *
 * @returns null when HA has none; both words when the entities call the state differently.
 * @example stateWord({ state: "on", of: { entityIds: ["binary_sensor.door"] }, lookup }) // "Geöffnet"
 */
export function stateWord({ state, of, lookup }: StateWordOptions): string | null {
  return joined({ places: placesFor({ of, lookup }), words: lookup.words, key: state });
}

/**
 * HA's name for an attribute, found where the words for states are.
 *
 * @returns null when HA has none; both names when the entities call it differently.
 */
export function attributeName({
  attribute,
  of,
  lookup,
}: AttributeTextOptions & { lookup: StateLookup }): string | null {
  const places = placesFor({ of: { ...of, attribute: undefined }, lookup });

  return joined({ places, words: lookup.attributes, key: attribute });
}

/** Parts of a name HA writes in capitals. */
const CAPITALS = new Set(["id", "ip", "mac", "gps"]);

/** A name for an attribute nobody has one for, made the way HA does: "Next rising", "IP address". */
export function madeUpName(attribute: string): string {
  const name = attribute
    .split("_")
    .map((part) => (CAPITALS.has(part) ? part.toUpperCase() : part))
    .join(" ");

  return capitalize(name);
}

type JoinedOptions = { places: string[][]; words: StateWords; key: string };

/** The first word each entity has, every word once. */
function joined({ places, words, key }: JoinedOptions): string | null {
  const found = places
    .map((list) => list.map((place) => wordAt({ words, place, key })).find(Boolean))
    .filter((word) => word !== undefined);

  return found.length > 0 ? [...new Set(found)].join(WORD_SEPARATOR) : null;
}

const SENSOR = "sensor";
/** Their state is what somebody wrote. */
const TEXT_DOMAINS = ["input_text", "text"];

const domainsOf = ({ entityIds, places = [] }: StateSource): string[] => [
  ...entityIds.map((entityId) => entityId.split(DOMAIN_SEPARATOR)[0] ?? ""),
  ...places.map((list) => list.at(-1) ?? ""),
];

/**
 * The value of an attribute and the state of a text helper: a text as it stands there, so "Unbekannt"
 * means just that and never `unknown`.
 */
export function isPlainText(of: StateSource): boolean {
  return of.attribute !== undefined || domainsOf(of).some((item) => TEXT_DOMAINS.includes(item));
}

/** Those and the state of a sensor can be any text; other states are HA's own. */
export function isFreeState(of: StateSource): boolean {
  return isPlainText(of) || domainsOf(of).includes(SENSOR);
}

/** Whether HA shows this text for some state of any kind of thing, and no state is called so. */
export function isWordOnly({ text, lookup }: { text: string; lookup: StateLookup }): boolean {
  const wanted = text.toLowerCase();
  const entries = Object.values(lookup.words).flatMap((ofPlace) => Object.entries(ofPlace));

  return (
    entries.some(([, word]) => word.toLowerCase() === wanted) &&
    !entries.some(([state]) => state === text)
  );
}

export type StateOfWordOptions = { word: string; of: StateSource; lookup: StateLookup };

/**
 * The state somebody means who types its word.
 *
 * @example stateOfWord({ word: "geöffnet", of: { entityIds: ["binary_sensor.door"] }, lookup }) // "on"
 */
export function stateOfWord({ word, of, lookup }: StateOfWordOptions): string | null {
  const wanted = word.toLowerCase();
  const entries = placesFor({ of, lookup })
    .flat()
    .flatMap((place) => Object.entries(lookup.words[place] ?? {}));

  return entries.find(([, text]) => text.toLowerCase() === wanted)?.[0] ?? null;
}

/** The attribute somebody means who types its name: "Lüftermodus" is fan_mode. */
export function attributeOfWord({ word, of, lookup }: StateOfWordOptions): string | null {
  const places = placesFor({ of: { ...of, attribute: undefined }, lookup });

  return stateOfWord({ word, of: { entityIds: [], places }, lookup: attributeWords(lookup) });
}

/** The attributes HA has names for, at the places of the things. */
export function attributesWithNames({ of, lookup }: Omit<StateWordOptions, "state">): string[] {
  const places = placesFor({ of: { ...of, attribute: undefined }, lookup }).flat();

  return [...new Set(places.flatMap((place) => Object.keys(lookup.attributes[place] ?? {})))];
}

/** The names of attributes in the place of the words for states, to search them the same way. */
const attributeWords = (lookup: StateLookup): StateLookup => ({
  ...lookup,
  words: lookup.attributes,
});

/** The states HA has words for, for each entity where its words are the most specific. */
export function statesWithWords({ of, lookup }: Omit<StateWordOptions, "state">): string[] {
  const states = placesFor({ of, lookup }).flatMap((places) => {
    const place = places.find((item) => lookup.words[item] !== undefined) ?? "";

    return Object.keys(lookup.words[place] ?? {});
  });

  return [...new Set(states)];
}
