import { FIELD_KIND, type FieldKind } from "@/core/blueprints/import/blueprintFormat";
import {
  HOME_ZONE,
  readSimpleConditional,
  SIMPLE_KIND,
  SUN,
  SUN_DOWN,
  toConditional,
  tryOutConditional,
  type SimpleCondition,
  type SimpleConditional,
  type SimpleKind,
  type SimpleValue,
} from "@/core/blueprints/form/conditional";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import { WEEKDAYS, type DryRunClock, type DryRunState } from "@/core/dryrun/dryrunFormat";
import { HELPER_AS, helperIdOf, helperUseOf } from "@/utils/blueprints/helperValues";

/**
 * "Je nachdem" in the fill page (0.17 D1, dummy version 74): a value that depends on rows of
 * conditions, the first row that fits wins, else "Sonst". HomeAce writes one formula
 * (`core/blueprints/form/conditional.ts`); "Ausprobieren" runs the same rows through the dry run with
 * demo values, so nothing in HA is switched.
 */

/** Entities a sentence "… ist an / aus" or "… über / unter" can name. */
export const ON_OFF_DOMAINS = ["input_boolean", "binary_sensor", "switch", "light", "fan"];
export const NUMBER_DOMAINS = ["sensor", "input_number", "number"];

/** Field kinds a row's value can be; the same kinds a helper goes in as a formula. */
const VALUE_FIELDS: ReadonlySet<FieldKind> = new Set([
  FIELD_KIND.number,
  FIELD_KIND.boolean,
  FIELD_KIND.time,
  FIELD_KIND.text,
]);

/** Only where every place of the ingredient takes a formula (probe15: a numeric_state limit does not). */
export function canBeConditional({
  recipe,
  ingredient,
}: {
  recipe: Recipe;
  ingredient: Ingredient;
}): boolean {
  if (!VALUE_FIELDS.has(ingredient.field)) return false;
  return helperUseOf({ recipe, ingredient })?.as === HELPER_AS.formula;
}

/** The rows of a value HomeAce wrote as "Je nachdem"; null for anything else. */
export function conditionalOf(value: unknown): SimpleConditional | null {
  return readSimpleConditional(value);
}

/** A row's value while it is typed: "" is not given yet. */
export type DraftValue = SimpleValue | "";

/** What a row value of this field is when nothing is typed. */
export function emptyValue(field: FieldKind): DraftValue {
  return field === FIELD_KIND.boolean ? false : "";
}

/** A fixed value of the field's kind, else null (a helper, a formula, a list …). */
function fixedOf(field: FieldKind, value: unknown): SimpleValue | null {
  if (field === FIELD_KIND.number) return typeof value === "number" ? value : null;
  if (field === FIELD_KIND.boolean) return typeof value === "boolean" ? value : null;
  if (typeof value !== "string" || value === "") return null;
  return helperIdOf({ field, value }) || value.includes("{{") ? null : value;
}

/**
 * The rows to start from. A fixed value becomes "Sonst", one row above it asks for the exception
 * (owner 01.12.: "aus einem festen Wert wird Sonst → [dieser Wert]").
 */
export function seedConditional({
  ingredient,
  value,
}: {
  ingredient: Ingredient;
  value: unknown;
}): { rows: { conditions: SimpleCondition[]; value: DraftValue }[]; otherwise: DraftValue } {
  const saved = conditionalOf(value);
  if (saved) return saved;
  const field = ingredient.field;
  const otherwise =
    fixedOf(field, value) ?? fixedOf(field, ingredient.default) ?? emptyValue(field);
  return {
    rows: [
      {
        conditions: [newCondition(SIMPLE_KIND.presence)],
        value: field === FIELD_KIND.boolean ? !otherwise : emptyValue(field),
      },
    ],
    otherwise,
  };
}

/** A new sentence of a kind, with something to start from. */
export function newCondition(kind: SimpleKind, entityId = ""): SimpleCondition {
  switch (kind) {
    case SIMPLE_KIND.presence:
      return { kind, isSomeone: false };
    case SIMPLE_KIND.sun:
      return { kind, isDown: true };
    case SIMPLE_KIND.onOff:
      return { kind, entityId, isOn: true };
    case SIMPLE_KIND.number:
      return { kind, entityId, isAbove: false, limit: Number.NaN };
    case SIMPLE_KIND.time:
      return { kind, from: "22:00", to: "06:00" };
  }
}

/** A sentence that still lacks something (an entity, a limit, a time). */
export function isConditionOpen(condition: SimpleCondition): boolean {
  if (condition.kind === SIMPLE_KIND.onOff) return condition.entityId === "";
  if (condition.kind === SIMPLE_KIND.number) {
    return condition.entityId === "" || !Number.isFinite(condition.limit);
  }
  if (condition.kind === SIMPLE_KIND.time) return condition.from === "" || condition.to === "";
  return false;
}

export const isValueOpen = (value: DraftValue): boolean => value === "";

// ---- "Ausprobieren" ----------------------------------------------------------------------------

/** The demo fields: start from the home as it is now, then changed by hand. */
export type TryOutDemo = {
  isSomeone: boolean;
  isSunDown: boolean;
  /** "HH:MM" */
  clock: string;
  onOff: Record<string, boolean>;
  numbers: Record<string, string>;
};

/** Which demo fields the rows need, in the order they first come up. */
export function demoNeeds(rows: { conditions: SimpleCondition[] }[]): {
  presence: boolean;
  sun: boolean;
  time: boolean;
  onOff: string[];
  numbers: string[];
} {
  const needs = {
    presence: false,
    sun: false,
    time: false,
    onOff: [] as string[],
    numbers: [] as string[],
  };
  for (const condition of rows.flatMap((row) => row.conditions)) {
    if (condition.kind === SIMPLE_KIND.presence) needs.presence = true;
    else if (condition.kind === SIMPLE_KIND.sun) needs.sun = true;
    else if (condition.kind === SIMPLE_KIND.time) needs.time = true;
    else if (condition.entityId === "") continue;
    else if (condition.kind === SIMPLE_KIND.onOff && !needs.onOff.includes(condition.entityId)) {
      needs.onOff.push(condition.entityId);
    } else if (
      condition.kind === SIMPLE_KIND.number &&
      !needs.numbers.includes(condition.entityId)
    ) {
      needs.numbers.push(condition.entityId);
    }
  }
  return needs;
}

const pad = (part: number): string => String(part).padStart(2, "0");

/** The demo as the home is now; a field that is added later starts from its state too. */
export function demoOfHome({
  states,
  now,
}: {
  states: Record<string, string>;
  now: Date;
}): TryOutDemo {
  const people = Number(states[HOME_ZONE]);
  const sun = states[SUN];
  const hours = now.getHours();
  return {
    isSomeone: Number.isFinite(people) ? people > 0 : true,
    isSunDown: sun === undefined ? hours < 7 || hours >= 19 : sun === SUN_DOWN,
    clock: `${pad(hours)}:${pad(now.getMinutes())}`,
    onOff: {},
    numbers: {},
  };
}

/** The value a demo field shows: set by hand, else the entity's state now. */
export function demoOnOff(demo: TryOutDemo, states: Record<string, string>, id: string): boolean {
  return demo.onOff[id] ?? states[id] === "on";
}

export function demoNumber(demo: TryOutDemo, states: Record<string, string>, id: string): string {
  if (demo.numbers[id] !== undefined) return demo.numbers[id];
  const state = states[id] ?? "";
  return Number.isFinite(Number.parseFloat(state)) ? state : "";
}

/** The row that wins with the demo values (-1: "Sonst"), worked out by the dry run. */
export function tryOutRow({
  rows,
  demo,
  states,
  now,
}: {
  rows: { conditions: SimpleCondition[] }[];
  demo: TryOutDemo;
  states: Record<string, string>;
  now: Date;
}): number {
  const needs = demoNeeds(rows);
  const demoStates: Record<string, DryRunState> = {
    [HOME_ZONE]: { state: demo.isSomeone ? "1" : "0" },
    [SUN]: { state: demo.isSunDown ? SUN_DOWN : "above_horizon" },
  };
  for (const id of needs.onOff) {
    demoStates[id] = { state: demoOnOff(demo, states, id) ? "on" : "off" };
  }
  for (const id of needs.numbers) demoStates[id] = { state: demoNumber(demo, states, id) };

  const [hours = 0, minutes = 0] = demo.clock.split(":").map(Number);
  const clock: DryRunClock = {
    epochMs: now.getTime(),
    weekday: WEEKDAYS[(now.getDay() + 6) % 7] ?? "mon",
    secondsOfDay: hours * 3600 + minutes * 60,
  };
  // Only the conditions count here; open sentences are left out so the rest can be tried
  const usable = rows.map((row) => ({
    conditions: row.conditions.filter((condition) => !isConditionOpen(condition)),
    value: 0,
  }));
  const conditional = toConditional({ rows: usable, otherwise: 0 });
  return tryOutConditional({ conditional, states: demoStates, clock }).row;
}
