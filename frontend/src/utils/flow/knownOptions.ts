import type { EntityOption, StateSource } from "@/types/editor";

import { isTemplate } from "./valueEditors";

/** An ingredient's marker stands for the value of a blueprint's user, not for an option. */
const PLACEHOLDER = "homeace_input.";

/**
 * Attributes whose values HA itself checks when an action sets them. Of the others (source, effect,
 * fan speed, a humidifier's mode) each integration decides alone, so nobody may say that HA stops there.
 */
const CHECKED_ATTRIBUTES: ReadonlySet<string> = new Set([
  "fan_mode",
  "preset_mode",
  "swing_mode",
  "swing_horizontal_mode",
  "operation_mode",
]);

/** Whether HA itself refuses a value its target does not list, when the action runs. */
function isCheckedByHa({ attribute, isUnchecked }: StateSource): boolean {
  return !isUnchecked && (attribute === undefined || CHECKED_ATTRIBUTES.has(attribute));
}

type OptionsOptions = {
  of: StateSource;
  /** All entities from HA; empty while they are not loaded (then nothing is known). */
  entities: EntityOption[];
};

/** What one entity says its state, or an attribute of it, can be; null when it lists nothing. */
function listOf({ entity, of }: { entity: EntityOption; of: StateSource }): string[] | null {
  const { attribute } = of;
  const list = attribute === undefined ? entity.options : entity.attributeValues?.[attribute];

  return list && list.length > 0 ? list : null;
}

function targetsOf({ of, entities }: OptionsOptions): (EntityOption | undefined)[] {
  return of.entityIds.map((entityId) => entities.find((entity) => entity.entityId === entityId));
}

/**
 * Whether the options of everything a value goes to are known, so no other value can be meant. Not
 * where HA does not check it: a TV takes an app's ID as its source without listing it. Not with a
 * whole area or an ingredient among the targets (its default is only one of the things it can be),
 * and not with an entity that lists nothing.
 */
export function areOptionsKnown({ of, entities }: OptionsOptions): boolean {
  if (!isCheckedByHa(of)) return false;
  if (of.isOpen || of.isDefault || (of.places ?? []).length > 0) return false;
  if (of.entityIds.length === 0) return false;

  return targetsOf({ of, entities }).every(
    (entity) => entity !== undefined && listOf({ entity, of }) !== null,
  );
}

export type MissingOption = {
  /** The value as it stands in the config. */
  value: string;
  /** The first target that does not have it. */
  name: string;
};

/**
 * The target that has no such option, so HA stops there when the action runs. A hint only: whether
 * the change can be saved never hangs on it. Null for a formula, an ingredient (with a default as
 * well), an own script's field and whatever nobody can list.
 */
export function missingOptionOf({
  value,
  of,
  entities,
}: OptionsOptions & { value: unknown }): MissingOption | null {
  if (!isCheckedByHa(of) || of.isDefault) return null;
  if (typeof value !== "string" && typeof value !== "number") return null;

  const text = String(value);
  if (text === "" || isTemplate(text) || text.startsWith(PLACEHOLDER)) return null;

  for (const entity of targetsOf({ of, entities })) {
    const list = entity ? listOf({ entity, of }) : null;
    if (entity && list && !list.includes(text)) return { value: text, name: entity.name };
  }

  return null;
}
