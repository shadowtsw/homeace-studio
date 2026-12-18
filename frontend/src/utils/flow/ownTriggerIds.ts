import type { EntityOption } from "@/types/editor";
import { isRecord } from "@/utils/record";

import { isTemplate } from "./valueEditors";

/**
 * The trigger IDs HomeAce gives when a value of an event is checked (0.17.0, Fund 18 and 33):
 * "<device> · <kind>", with " 2", " 3" … when another trigger of the flow has that one already.
 * It is HA's own field; HA only compares it, the text is for people to read.
 */

/** Between the name and the kind: "Living room dimmer · press_release". */
const SEPARATOR = " · ";

/** The number {@link freeTriggerId} puts after a taken ID: 2 and up. */
const COUNTER = / (?:[2-9]|[1-9]\d+)$/;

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

/** The ID HomeAce gives a trigger of this kind: "Living room dimmer · press_release". */
export const ownTriggerId = ({ name, eventType }: { name: string; eventType: string }): string =>
  `${name}${SEPARATOR}${eventType}`;

/** The name an entity gives such an ID: its device's, else its own. */
export const idNameOf = (entity: Pick<EntityOption, "deviceName" | "name">): string =>
  entity.deviceName ?? entity.name;

/** The ID itself when no other trigger has it, else the first free one with " 2", " 3" … */
export function freeTriggerId({
  base,
  taken,
}: {
  base: string;
  taken: ReadonlySet<string>;
}): string {
  if (!taken.has(base)) return base;

  let number = 2;
  while (taken.has(`${base} ${number}`)) number += 1;
  return `${base} ${number}`;
}

/**
 * The name and the kind of an ID in HomeAce's form for one of these kinds; null for every other ID
 * (one the user chose). The name is read as it stands: the device may have another name by now.
 *
 * @example ownTriggerIdParts({ id: "Hall dimmer · hold 2", eventTypes: ["hold"] })
 * // { name: "Hall dimmer", eventType: "hold" }
 */
export function ownTriggerIdParts({
  id,
  eventTypes,
}: {
  id: string;
  eventTypes: readonly string[];
}): { name: string; eventType: string } | null {
  // Without the counter only after the ID as it is: a kind may end in a number itself
  for (const form of [id, id.replace(COUNTER, "")]) {
    for (const eventType of eventTypes) {
      const end = `${SEPARATOR}${eventType}`;
      if (eventType !== "" && form.endsWith(end) && form.length > end.length) {
        return { name: form.slice(0, -end.length), eventType };
      }
    }
  }

  return null;
}

/** Every formula of a config, at any depth. */
export function templatesOf(value: unknown): string[] {
  if (typeof value === "string") return isTemplate(value) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(templatesOf);

  return isRecord(value) ? Object.values(value).flatMap(templatesOf) : [];
}

/** Does one of these formulas read the trigger's ID, or name this one? Then it is never renamed. */
export const readsTriggerId = ({ templates, id }: { templates: string[]; id: string }): boolean =>
  templates.some((text) => readsId(text) || text.includes(id));

/**
 * What an ID in HomeAce's form still names that its trigger no longer has (Fund 33, owner 17.12.):
 * a kind it lost, the name of another device, or both as the ID writes them; null when it fits or
 * is the user's own. A device is only another one when an event entity of HA has its name.
 */
export function staleTriggerIdPart({
  id,
  kinds,
  knownKinds,
  name,
  otherNames,
}: {
  id: string;
  /** The trigger's kinds. */
  kinds: readonly string[];
  /** Every kind the entity knows. */
  knownKinds: readonly string[];
  /** The name the trigger's entity gives such an ID; null when HA does not know it. */
  name: string | null;
  /** The names event entities give such an ID. */
  otherNames: readonly string[];
}): string | null {
  const own = ownTriggerIdParts({ id, eventTypes: [...new Set([...kinds, ...knownKinds])] });
  if (!own) return null;
  const isKindGone = !kinds.includes(own.eventType);
  const isOtherDevice = own.name !== name && otherNames.includes(own.name);

  if (isKindGone && isOtherDevice) return ownTriggerId(own);
  if (isKindGone) return own.eventType;
  return isOtherDevice ? own.name : null;
}
