import type { EntityOption } from "@/types/editor";
import { ENTITY_ID_AFTER_STATES, ENTITY_ID_PATTERN_SOURCE } from "@/core/entityId";
import { domainOf } from "@/utils/entities/entityId";

/**
 * Formulas (Jinja templates) as the flow shows them (0.17 #7, docs/features/templates.md). Two simple
 * patterns read as words: "Wert von [X]" and "[X] ist an/aus". Everything else stays a formula. The
 * browser never runs a template: it only looks at the text; HA computes ("Ergebnis jetzt").
 */

/** What a formula is, when it is one of the two simple patterns. */
export type FormulaPattern =
  { kind: "value"; entityId: string } | { kind: "state"; entityId: string; state: "on" | "off" };

/** An entity ID: the domain starts with a letter, so "21.5" in quotes is no ID. */
const ID = `(${ENTITY_ID_PATTERN_SOURCE})`;
/** A quoted ID, in single or double quotes (the same on both ends). */
export const QUOTED_ID = `(['"])${ID}\\1`;

/** `{{ states('sensor.x') | float }}`, spaces anywhere HA allows them. */
const VALUE_PATTERN = new RegExp(
  `^\\s*\\{\\{\\s*states\\(\\s*${QUOTED_ID}\\s*\\)\\s*\\|\\s*float\\s*\\}\\}\\s*$`,
);
/** `{{ is_state('light.x', 'on') }}` or `'off'`. */
const STATE_PATTERN = new RegExp(
  `^\\s*\\{\\{\\s*is_state\\(\\s*${QUOTED_ID}\\s*,\\s*(['"])(on|off)\\3\\s*\\)\\s*\\}\\}\\s*$`,
);

/**
 * One of the two simple patterns, or null for any other formula (and for anything that is no text).
 *
 * @example readFormula("{{ states('sensor.t') | float }}") // { kind: "value", entityId: "sensor.t" }
 * @example readFormula("{{ is_state('light.a', 'off') }}") // { kind: "state", entityId: "light.a", state: "off" }
 * @example readFormula("{{ states('sensor.t') | float + 1 }}") // null
 */
export function readFormula(text: unknown): FormulaPattern | null {
  if (typeof text !== "string") return null;

  const value = VALUE_PATTERN.exec(text);
  if (value?.[2]) return { kind: "value", entityId: value[2] };

  const state = STATE_PATTERN.exec(text);
  if (state?.[2]) {
    return { kind: "state", entityId: state[2], state: state[4] === "on" ? "on" : "off" };
  }

  return null;
}

/** IDs in quotes, and HA's other way to write them: `states.sensor.x`. */
const QUOTED_IDS = new RegExp(QUOTED_ID, "g");
const STATES_DOT_IDS = new RegExp(`\\b${ENTITY_ID_AFTER_STATES.source}`, "g");

/**
 * The entity IDs a formula names, each once, in the order they stand. Only IDs in quotes or after
 * `states.` count, so a number like 21.5 or a filter is never taken for one.
 *
 * @example entityIdsIn("{{ states('sensor.a') | float + states.sensor.b.state | float }}")
 *   // ["sensor.a", "sensor.b"]
 */
export function entityIdsIn(text: string): string[] {
  const found = [
    ...[...text.matchAll(QUOTED_IDS)].map((match) => ({ id: match[2] ?? "", at: match.index })),
    ...[...text.matchAll(STATES_DOT_IDS)].map((match) => ({ id: match[1] ?? "", at: match.index })),
  ].sort((first, second) => first.at - second.at);

  return [...new Set(found.map(({ id }) => id).filter((id) => id !== ""))];
}

/** The formula with its entity IDs blanked out: a word in an ID says nothing about the formula. */
export function withoutEntityIds(text: string): string {
  return text.replace(QUOTED_IDS, "''").replace(STATES_DOT_IDS, "states");
}

/** What HA has: every entity ID and every domain among them. */
export type KnownEntities = { ids: ReadonlySet<string>; domains: ReadonlySet<string> };

export function knownEntitiesOf(entityIds: Iterable<string>): KnownEntities {
  const ids = new Set(entityIds);
  return { ids, domains: new Set([...ids].map(domainOf)) };
}

/**
 * The IDs of a formula HA does not have. Only IDs of a domain HA has count: a quoted "image.png" in a
 * home without images is text, not a typo.
 */
export function unknownEntityIdsIn({
  text,
  known,
}: {
  text: string;
  known: KnownEntities;
}): string[] {
  return entityIdsIn(text).filter((id) => known.domains.has(domainOf(id)) && !known.ids.has(id));
}

/** Typos up to this many letters away get "Meintest du …?". */
const MAX_DISTANCE = 3;

/** How many letters to change, add or drop to get from one text to the other (Levenshtein). */
export function distanceBetween(first: string, second: string): number {
  let previous = Array.from({ length: second.length + 1 }, (_, index) => index);

  for (let row = 1; row <= first.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= second.length; column += 1) {
      const isSame = first[row - 1] === second[column - 1];
      current[column] = Math.min(
        (previous[column] ?? 0) + 1,
        (current[column - 1] ?? 0) + 1,
        (previous[column - 1] ?? 0) + (isSame ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[second.length] ?? 0;
}

/**
 * The known ID closest to a typo, at most three letters away; null when none is that close or two
 * are equally close (then a guess could be the wrong one).
 *
 * @example closestEntityId({ id: "binary_sensor.fenster_arbeitszimer", ids }) // "binary_sensor.fenster_arbeitszimmer"
 */
export function closestEntityId({ id, ids }: { id: string; ids: Iterable<string> }): string | null {
  let best: string | null = null;
  let bestDistance = MAX_DISTANCE + 1;
  let isTie = false;

  for (const candidate of ids) {
    // Longer apart than the limit: never close enough, no need to count
    if (Math.abs(candidate.length - id.length) > MAX_DISTANCE) continue;

    const distance = distanceBetween(id, candidate);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
      isTie = false;
    } else if (distance === bestDistance) {
      isTie = true;
    }
  }
  return best !== null && !isTie && bestDistance > 0 ? best : null;
}

/**
 * The formula with one ID replaced by another, where it stands as an ID (in quotes or after
 * `states.`); the rest of the text stays as it is.
 */
export function replaceEntityId({
  text,
  from,
  to,
}: {
  text: string;
  from: string;
  to: string;
}): string {
  return text
    .replace(QUOTED_IDS, (match: string, quote: string, id: string) =>
      id === from ? `${quote}${to}${quote}` : match,
    )
    .replace(STATES_DOT_IDS, (match: string, id: string) => (id === from ? `states.${to}` : match));
}

/** Domains whose state is on or off. */
const ON_OFF_DOMAINS = new Set([
  "automation",
  "binary_sensor",
  "fan",
  "humidifier",
  "input_boolean",
  "light",
  "remote",
  "schedule",
  "script",
  "siren",
  "switch",
]);

/** Domains whose state is a number. */
const NUMBER_DOMAINS = new Set(["counter", "input_number", "number"]);

const isNumberText = (text: string): boolean => text.trim() !== "" && Number.isFinite(Number(text));

/** How a formula reads an entity: its number, on or off, or its state as text. */
export type SnippetKind = "number" | "onOff" | "text";

/** By what the entity is: a number, on/off, or anything else (a person, a selection, a text). */
export function snippetKindOf(
  entity: Pick<EntityOption, "entityId" | "domain" | "state" | "unit">,
): SnippetKind {
  if (ON_OFF_DOMAINS.has(entity.domain)) return "onOff";
  if (NUMBER_DOMAINS.has(entity.domain)) return "number";
  if (entity.domain === "sensor" && (entity.unit !== null || isNumberText(entity.state))) {
    return "number";
  }
  return "text";
}

/**
 * What "In Formel einfügen" puts at the cursor (owner, 09.12.): a number `states('…') | float`,
 * on/off `is_state('…', 'on')`, anything else `states('…')`. An empty formula gets `{{ }}` around it.
 *
 * @example snippetFor({ entityId: "sensor.t", kind: "number", isEmpty: true })
 *   // "{{ states('sensor.t') | float }}"
 */
export function snippetFor({
  entityId,
  kind,
  isEmpty,
}: {
  entityId: string;
  kind: SnippetKind;
  isEmpty: boolean;
}): string {
  let read = `states('${entityId}')`;
  if (kind === "number") read = `states('${entityId}') | float`;
  else if (kind === "onOff") read = `is_state('${entityId}', 'on')`;

  return isEmpty ? `{{ ${read} }}` : read;
}
