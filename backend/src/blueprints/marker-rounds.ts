import { INPUT_TAG, MAX_TREE_DEPTH } from "../core/blueprints/import/blueprintFormat";
import { readBlueprint } from "../core/blueprints/import/readBlueprint";
import { hasOwn, isInputRef, isRecord, type Raw } from "../core/blueprints/import/tree";
import {
  hiddenInputs,
  VISIBLE_OPERATOR,
  visibilityInputs,
  type ShownWhen,
  type VisibilityInput,
  type VisibleCondition,
} from "../core/blueprints/import/visibility";

/** Substitute calls for one installed blueprint at most; one is enough without `visible`. */
export const MAX_MARKER_ROUNDS = 8;

export type MarkerRound = {
  /** The input for `blueprint/substitute`: markers, and values that show hidden inputs. */
  input: Raw;
  /** The hidden inputs this round brings back as markers (none for round one: it has all others). */
  keys: string[];
};

/**
 * The inputs for `blueprint/substitute` that bring back the places HA hides by `visible` (HA
 * 2026.11). With markers alone a condition like `value: true` does not hold, so HA hides the input
 * and puts its default where the marker belongs. Round one is the markers; each further round
 * gives the inputs a hidden one depends on a value that shows it (`eq` and `in` the value they
 * name, `not_exists` nothing) and keeps the markers everywhere else. Hidden inputs that need other
 * values go into another round. What no round shows (`visible: false`, conditions that never hold,
 * an input whose own value decides whether it shows, more than `MAX_MARKER_ROUNDS`) stays a gap: its place keeps the default, as before 0.17.0.
 *
 * @param metadata - HA's `blueprint/list` metadata of the file (the `blueprint:` header).
 * @param markers - Input key → its marker.
 */
export function markerRounds({
  metadata,
  markers,
}: {
  metadata: Raw;
  markers: Raw;
}): MarkerRound[] {
  const inputs = visibilityInputs(readBlueprint({ blueprint: metadata }));
  const first: MarkerRound = { input: markers, keys: [] };
  const hidden = hiddenInputs({ inputs, values: markers });
  if (hidden.size === 0) return [first];

  const shownWhenOf = new Map(inputs.map((input) => [input.key, input.shownWhen]));
  const rounds: { values: Raw; keys: string[] }[] = [];
  for (const key of hidden) {
    const wanted = valuesShowing(key, shownWhenOf);
    if (wanted === null) continue;
    const round = rounds.find((candidate) =>
      joins({ round: candidate, wanted, key, inputs, markers }),
    );
    if (round) {
      Object.assign(round.values, wanted);
      round.keys.push(key);
    } else if (
      rounds.length + 1 < MAX_MARKER_ROUNDS &&
      shows({ values: wanted, keys: [key], inputs, markers })
    ) {
      rounds.push({ values: { ...wanted }, keys: [key] });
    }
  }
  return [first, ...rounds.map(({ values, keys }) => ({ input: { ...markers, ...values }, keys }))];
}

const NO_VALUE = Symbol("no value");
const MARKER_HOLDS = Symbol("the marker makes it hold");

/**
 * Values for the inputs `key` depends on that make its conditions hold, also those of the inputs
 * these depend on (a hidden input reads as absent); null when no values can, or when `key` itself
 * would need a value (it depends on itself: its place would hold the value, not its marker).
 */
function valuesShowing(key: string, shownWhenOf: Map<string, ShownWhen>): Raw | null {
  const values = Object.create(null) as Raw;
  const pending = [key];
  const seen = new Set<string>();
  while (pending.length > 0) {
    const current = pending.pop() as string;
    if (seen.has(current)) continue;
    seen.add(current);
    const shownWhen = shownWhenOf.get(current) ?? true;
    if (shownWhen === false) return null;
    if (shownWhen === true) continue;
    for (const condition of shownWhen) {
      const value = valueFor(condition);
      if (value === NO_VALUE) return null;
      // The input must be shown itself to hold its marker or its value
      if (value !== null) pending.push(condition.field);
      if (value === MARKER_HOLDS) continue;
      if (hasOwn(values, condition.field) && values[condition.field] !== value) return null;
      values[condition.field] = value;
    }
  }
  return hasOwn(values, key) ? null : values;
}

/** The value that makes one condition hold; a marker (a text no one compares with) holds the rest. */
function valueFor(condition: VisibleCondition): unknown {
  switch (condition.operator ?? VISIBLE_OPERATOR.eq) {
    case VISIBLE_OPERATOR.eq:
      return condition.value;
    case VISIBLE_OPERATOR.in:
      return Array.isArray(condition.value) && condition.value.length > 0
        ? condition.value[0]
        : NO_VALUE;
    case VISIBLE_OPERATOR.notExists:
      return null;
    default:
      return MARKER_HOLDS;
  }
}

/** Whether these values with markers elsewhere show every one of `keys`. */
function shows({
  values,
  keys,
  inputs,
  markers,
}: {
  values: Raw;
  keys: string[];
  inputs: VisibilityInput[];
  markers: Raw;
}): boolean {
  const hidden = hiddenInputs({ inputs, values: { ...markers, ...values } });
  return keys.every((key) => !hidden.has(key));
}

/** Whether `wanted` joins a round without other values for its inputs and without hiding any. */
function joins({
  round,
  wanted,
  key,
  inputs,
  markers,
}: {
  round: { values: Raw; keys: string[] };
  wanted: Raw;
  key: string;
  inputs: VisibilityInput[];
  markers: Raw;
}): boolean {
  for (const field of Object.keys(wanted))
    if (hasOwn(round.values, field) && round.values[field] !== wanted[field]) return false;
  // An input the round brings back keeps its marker: no value for it
  if (hasOwn(round.values, key) || round.keys.some((shown) => hasOwn(wanted, shown))) return false;
  return shows({
    values: { ...round.values, ...wanted },
    keys: [...round.keys, key],
    inputs,
    markers,
  });
}

/**
 * One body from the rounds' bodies (markers already turned back into `!input`): round one's, and
 * where a later round has the `!input` of a hidden input it brings back, that one. The bodies are
 * walked side by side; they differ only there and where an input got a value.
 */
export function mergeRounds({
  bodies,
  rounds,
}: {
  bodies: unknown[];
  rounds: MarkerRound[];
}): unknown {
  let merged = bodies[0];
  for (let index = 1; index < bodies.length; index += 1) {
    const wanted = new Set(rounds[index]?.keys ?? []);
    merged = mergeAt(merged, bodies[index], wanted, 0);
  }
  return merged;
}

function mergeAt(base: unknown, other: unknown, wanted: Set<string>, depth: number): unknown {
  if (depth > MAX_TREE_DEPTH) return base;
  if (isInputRef(other) && wanted.has(other[INPUT_TAG])) return other;
  if (isInputRef(base)) return base;
  if (Array.isArray(base) && Array.isArray(other) && base.length === other.length)
    return base.map((item, index) => mergeAt(item, other[index], wanted, depth + 1));
  if (isRecord(base) && isRecord(other)) {
    const copy: Raw = {};
    for (const key of Object.keys(base))
      copy[key] = hasOwn(other, key)
        ? mergeAt(base[key], other[key], wanted, depth + 1)
        : base[key];
    return copy;
  }
  return base;
}
