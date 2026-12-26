import type { EntityOption, StateSource } from "@/types/editor";

import { isFreeState, statesWithWords, type StateLookup } from "./stateWords";

const DOMAIN_SEPARATOR = ".";
const ON_OFF = ["on", "off"];

/** The usual states per domain, as HA stores them (not translated). */
export const DOMAIN_STATES: Record<string, string[]> = {
  automation: ON_OFF,
  binary_sensor: ON_OFF,
  fan: ON_OFF,
  input_boolean: ON_OFF,
  light: ON_OFF,
  script: ON_OFF,
  switch: ON_OFF,
  update: ON_OFF,
  alarm_control_panel: [
    "disarmed",
    "armed_home",
    "armed_away",
    "armed_night",
    "armed_vacation",
    "triggered",
  ],
  climate: ["off", "heat", "cool", "heat_cool", "auto", "dry", "fan_only"],
  cover: ["open", "closed", "opening", "closing"],
  device_tracker: ["home", "not_home"],
  lock: ["locked", "unlocked", "locking", "unlocking", "jammed", "open"],
  media_player: ["off", "on", "idle", "playing", "paused", "standby"],
  person: ["home", "not_home"],
  sun: ["above_horizon", "below_horizon"],
  timer: ["idle", "active", "paused"],
  valve: ["open", "closed", "opening", "closing"],
  vacuum: ["cleaning", "docked", "idle", "paused", "returning", "error"],
};

export type StateSuggestionsOptions = {
  /** The entities of the block, or the attribute of theirs. */
  of: StateSource;
  /** All entities from HA (may still be empty while loading). */
  entities: EntityOption[];
  lookup: StateLookup;
  /** Never offered. */
  hidden?: string[];
  /** Only what the entities say they can be. */
  isOwnOnly?: boolean;
};

/**
 * States worth offering for "changes to …" and "is …": what the entity says it can be (select
 * helpers), else the usual states of its domain, and what it is right now. Of an attribute what the
 * entity lists, else the values HA has words for.
 *
 * @example stateSuggestions({ of: { entityIds: ["light.flur"] }, entities, lookup }) // ["on", "off"]
 */
export function stateSuggestions({
  of,
  entities,
  lookup,
  hidden = [],
  isOwnOnly = false,
}: StateSuggestionsOptions): string[] {
  const byId = new Map(entities.map((entity) => [entity.entityId, entity]));
  const ofEntities = isOwnOnly ? ownStates({ of, byId }) : likelyStates({ of, byId, lookup });
  const suggested = [...ofEntities, ...placeStates({ of, lookup })];

  return [...new Set(suggested)].filter((state) => state !== "" && !hidden.includes(state));
}

type StatesOptions = { of: StateSource; byId: Map<string, EntityOption> };

function ownStates({ of, byId }: StatesOptions): string[] {
  const { entityIds, attribute } = of;

  return entityIds.flatMap((entityId) => {
    const entity = byId.get(entityId);
    const list = attribute === undefined ? entity?.options : entity?.attributeValues?.[attribute];

    return list ?? [];
  });
}

/** Yes and no of an attribute are no text in HA: as text they would never match. */
const BOOLEANS = ["true", "false"];

function attributeValues({ of, byId, lookup }: StatesOptions & { lookup: StateLookup }): string[] {
  const listed = ownStates({ of, byId });
  if (listed.length > 0) return listed;

  return statesWithWords({ of, lookup }).filter((value) => !BOOLEANS.includes(value));
}

/**
 * What a thing not known by ID can be: an ingredient of a blueprint, by the kinds its selector allows
 * (0.17.0, Fund 43). There is no entity to ask, so this counts even where only own states do.
 */
function placeStates({ of, lookup }: Pick<StateSuggestionsOptions, "of" | "lookup">): string[] {
  return (of.places ?? []).flatMap((list) => {
    const ofPlace: StateSource = { entityIds: [], places: [list], attribute: of.attribute };
    const usual = of.attribute === undefined ? DOMAIN_STATES[list.at(-1) ?? ""] : undefined;
    if (usual) return usual;
    if (of.attribute === undefined && isFreeState(ofPlace)) return [];

    return statesWithWords({ of: ofPlace, lookup }).filter((value) => !BOOLEANS.includes(value));
  });
}

function likelyStates({ of, byId, lookup }: StatesOptions & { lookup: StateLookup }): string[] {
  if (of.attribute !== undefined) return attributeValues({ of, byId, lookup });

  const ofDomain = (domain: string): string[] => DOMAIN_STATES[domain] ?? [];
  // A whole area: whatever its entities can be
  if (of.entityIds.length === 0) return (of.domains ?? []).flatMap(ofDomain);

  return of.entityIds.flatMap((entityId) => {
    const entity = byId.get(entityId);
    const domain = entityId.split(DOMAIN_SEPARATOR)[0] ?? "";

    return [...(entity?.options ?? ofDomain(domain)), entity?.state ?? ""];
  });
}
