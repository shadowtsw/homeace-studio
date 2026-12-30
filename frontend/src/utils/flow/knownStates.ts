import type { EntityOption, StateSource } from "@/types/editor";

import { DOMAIN_STATES } from "./stateSuggestions";
import { isFreeState, NO_STATES, statesWithWords, type StateLookup } from "./stateWords";

const DOMAIN_SEPARATOR = ".";

/**
 * Kinds whose states nobody can list in full although HA has words for some: a person can be in any
 * zone, a water heater has modes of its own, a group has the states of its members.
 */
const OPEN_DOMAINS = ["person", "device_tracker", "water_heater", "group"];

/** Kinds where HA has words for every state, beside those with their usual states. */
const WORDED_DOMAINS = [
  "calendar",
  "camera",
  "humidifier",
  "lawn_mower",
  "remote",
  "schedule",
  "siren",
  "weather",
];

const isClosed = (domain: string): boolean =>
  !OPEN_DOMAINS.includes(domain) && (domain in DOMAIN_STATES || WORDED_DOMAINS.includes(domain));

/** Whether things of these kinds (`StateSource.places`) can have states nobody can list. */
export function hasOpenStates(places: string[][]): boolean {
  return places.length === 0 || places.some((list) => !isClosed(list.at(-1) ?? ""));
}

/** A kind of thing: "binary_sensor" of class "motion"; without a class any of the domain. */
export type ThingKind = { domain: string; deviceClass: string };

/** The kinds of the things a state is asked of, each once. */
export function kindsOf({
  of,
  entities,
}: Pick<KnownStatesOptions, "of" | "entities">): ThingKind[] {
  const named = of.entityIds.map((entityId) => {
    const entity = entities.find((item) => item.entityId === entityId);
    return [entityId.split(DOMAIN_SEPARATOR)[0], entity?.deviceClass ?? ""];
  });
  // "binary_sensor.motion" stands before its domain
  const allowed = (of.places ?? []).map(([place = ""]) => place.split(DOMAIN_SEPARATOR));
  const kinds = new Map(
    [...named, ...allowed].map(([domain = "", deviceClass = ""]) => [
      `${domain}.${deviceClass}`,
      { domain, deviceClass },
    ]),
  );

  return [...kinds.values()];
}

export type KnownStatesOptions = {
  of: StateSource;
  entities: EntityOption[];
  lookup: StateLookup;
};

/**
 * Every state the things can have, so anything else is a text HA never compares equal (0.17.0,
 * Fund 43).
 *
 * @returns null where nobody can list them: sensors, attributes, zones, selections HomeAce does not
 *   know, an ingredient of any kind, and while HA's words are not there yet.
 */
export function knownStates({ of, entities, lookup }: KnownStatesOptions): string[] | null {
  const { entityIds, places = [] } = of;
  const isUnnamed = entityIds.length + places.length === 0;
  const hasWords = Object.keys(lookup.words).length > 0;
  if (of.isOpen || isUnnamed || !hasWords || isFreeState(of)) return null;

  const states = new Set([...NO_STATES, ...statesWithWords({ of, lookup })]);
  const addDomain = (domain: string): boolean => {
    const worded = statesWithWords({ of: { entityIds: [], places: [[domain]] }, lookup });
    for (const state of [...(DOMAIN_STATES[domain] ?? []), ...worded]) states.add(state);
    return isClosed(domain);
  };

  for (const entityId of entityIds) {
    const entity = entities.find((item) => item.entityId === entityId);
    for (const state of entity?.options ?? []) states.add(state);
    if (entity && !entity.isStateHidden) states.add(entity.state);
    const isListed = addDomain(entityId.split(DOMAIN_SEPARATOR)[0] ?? "");
    // A selection the app knows says itself what it can be
    if (!isListed && !entity?.options) return null;
  }
  if (!places.every((list) => addDomain(list.at(-1) ?? ""))) return null;

  return [...states];
}
