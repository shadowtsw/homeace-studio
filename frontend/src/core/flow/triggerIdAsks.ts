// Copied from core/flow/triggerIdAsks.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { isRecord, isTemplate } from "../blueprints/import/tree";

/**
 * How steps ask for the ID of the trigger that started a run (0.17.0, G2): the condition "Ausgelöst
 * durch" (`condition: trigger`, `id:`), also inside "Je nachdem" and "Wenn", and a formula that
 * reads `trigger.id`. One reading for the flow editor and for the backend, which looks into the own
 * steps automations put into the places of an own blueprint (0.17.3, Session 140).
 */

/** HA's condition "Ausgelöst durch". */
export const TRIGGER_CONDITION = "trigger";

/** A trigger's own ID as HA reads it (a number is text to HA); null for none or an empty one. */
export function ownIdOf(raw: unknown): string | null {
  const id = isRecord(raw) ? raw.id : undefined;
  if (typeof id === "number") return String(id);
  return typeof id === "string" && id !== "" ? id : null;
}

/** The IDs a condition asks for, as text; an input of a blueprint is no text and stays out. */
export const askedOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).flatMap((id) =>
    typeof id === "string" || typeof id === "number" ? [String(id)] : [],
  );

/** The word `trigger` in a formula, wherever it stands (`wait.trigger` too). */
const TRIGGER_WORD = /\btrigger\b/g;

/**
 * Right after `trigger`: one field of it, by name (`.to_state`, `['to_state']`,
 * `.get('to_state'`). Anything else (`{{ trigger }}`, `| attr('id')`, `.items()`, `[key]`) may
 * pass the ID on, so it counts as reading it.
 */
const ONE_FIELD =
  /^\s*(?:\.\s*(?!get\b)([A-Za-z_]\w*)\b(?!\s*\()|\[\s*(["'])(\w*)\2\s*\]|\.\s*get\s*\(\s*(["'])(\w*)\4)/;

/**
 * Does a formula read the trigger's ID (review K1)? Every `trigger` counts, unless one field
 * other than `id` follows it: `{% set t = trigger %}{{ t.id }}` reads it, `trigger.to_state`
 * does not. In doubt it reads: then nothing is renamed.
 */
export function readsId(text: string): boolean {
  return [...text.matchAll(TRIGGER_WORD)].some(({ index }) => {
    const field = ONE_FIELD.exec(text.slice(index + "trigger".length));
    const name = field?.[1] ?? field?.[3] ?? field?.[5];

    return name === undefined || name === "id";
  });
}

/** A text in quotes inside a formula: `'fenster_auf'`, `"fenster_auf"`. */
const QUOTED = /(["'])((?:(?!\1)[^\\\n]){1,255})\1/g;

/** What steps ask for: IDs by name, and whether a formula reads the ID without naming one. */
export type IdAsks = { ids: string[]; readsAny: boolean };

/** Limits for steps from outside (an automation's values): how far and how much is looked at. */
export const ASK_LIMITS = { nodes: 20_000, depth: 64, ids: 50, idLength: 255 } as const;

/**
 * The IDs steps ask for, at any depth: every "Ausgelöst durch", and the quoted texts of a formula
 * that reads the ID (`{{ trigger.id == 'fenster_auf' }}`: in doubt a quoted text counts, so a step
 * that may stop is named rather than passed over). A formula that reads the ID and quotes nothing
 * (`{{ trigger.id }}` in a message) sets `readsAny`. Looks at most at {@link ASK_LIMITS}.
 */
export function idAsksIn(value: unknown): IdAsks {
  const ids = new Set<string>();
  let readsAny = false;
  let nodes = 0;
  const add = (id: string): void => {
    if (ids.size < ASK_LIMITS.ids && id.length <= ASK_LIMITS.idLength) ids.add(id);
  };
  const visit = (item: unknown, depth: number): void => {
    nodes += 1;
    if (nodes > ASK_LIMITS.nodes || depth > ASK_LIMITS.depth) return;
    if (isTemplate(item)) {
      if (!readsId(item)) return;
      const quoted = [...item.matchAll(QUOTED)].map((match) => match[2] ?? "");
      if (quoted.length === 0) readsAny = true;
      quoted.forEach(add);
      return;
    }
    if (Array.isArray(item)) {
      item.forEach((entry) => visit(entry, depth + 1));
      return;
    }
    if (!isRecord(item)) return;
    if (item.condition === TRIGGER_CONDITION) askedOf(item.id).forEach(add);
    for (const entry of Object.values(item)) visit(entry, depth + 1);
  };
  visit(value, 0);
  return { ids: [...ids], readsAny };
}

/**
 * The own IDs of triggers in a list of triggers, also in the `triggers` of a trigger that holds
 * more (HA's list form), at most {@link ASK_LIMITS}.
 */
export function triggerIdsIn(value: unknown, depth = 0): string[] {
  if (depth > ASK_LIMITS.depth) return [];
  if (Array.isArray(value)) return value.flatMap((item) => triggerIdsIn(item, depth + 1));
  if (!isRecord(value)) return [];
  const own = ownIdOf(value);
  return [...(own === null ? [] : [own]), ...triggerIdsIn(value.triggers, depth + 1)];
}
