// Copied from core/blueprints/recipe/stepNeeds.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { isInputRef, isRecord, own, type Raw } from "../import/tree";

/**
 * What HA cannot do without in a step (0.17.2, Fund 73), per kind of trigger and condition. Only what
 * every Home Assistant since 2025.8 refuses, read from its schemas and measured against saving and
 * loading (scripts/ha-check, "Unfinished steps"). Who uses it: `unfinished.ts` and the orange fields.
 */

export const STEP_SECTION = {
  trigger: "trigger",
  condition: "condition",
  action: "action",
} as const;
export type StepSection = (typeof STEP_SECTION)[keyof typeof STEP_SECTION];

/** What a kind of trigger or condition cannot do without. */
export type StepNeeds = {
  fields: readonly string[];
  /** One of these has to be there. */
  oneOf?: readonly string[];
  /** Of all these the ones HA takes with nothing in them, as long as the key is there (`at: null`). */
  mayBeNull?: readonly string[];
  /** A `target`; what is in it is not asked, HA takes an empty one (`target: {}`). */
  hasTarget?: boolean;
};

const LISTED: Record<"trigger" | "condition", Record<string, StepNeeds>> = {
  trigger: {
    state: { fields: ["entity_id"] },
    numeric_state: { fields: ["entity_id"], oneOf: ["above", "below"] },
    time: { fields: ["at"], mayBeNull: ["at"] },
    time_pattern: { fields: [], oneOf: ["minutes", "hours", "seconds"] },
    sun: { fields: ["event"] },
    template: { fields: ["value_template"] },
    event: { fields: ["event_type"], mayBeNull: ["event_type"] },
    homeassistant: { fields: ["event"] },
    tag: { fields: ["tag_id"], mayBeNull: ["tag_id"] },
    conversation: { fields: ["command"] },
    zone: { fields: ["entity_id", "zone"] },
    geo_location: { fields: ["source", "zone"] },
    calendar: { fields: ["entity_id"] },
    webhook: { fields: ["webhook_id"] },
    mqtt: { fields: ["topic"] },
  },
  condition: {
    state: { fields: ["entity_id", "state"] },
    numeric_state: { fields: ["entity_id"], oneOf: ["above", "below"] },
    time: { fields: [], oneOf: ["after", "before", "weekday"], mayBeNull: ["weekday"] },
    sun: { fields: [], oneOf: ["after", "before"] },
    template: { fields: ["value_template"] },
    zone: { fields: ["entity_id", "zone"] },
    trigger: { fields: ["id"], mayBeNull: ["id"] },
  },
};

/** The fields a hand-made kind cannot do without; null for a kind HA describes itself. */
export function listedNeeds(section: StepSection, kind: string): StepNeeds | null {
  if (section === STEP_SECTION.action) return null;
  const kinds = LISTED[section];
  return Object.prototype.hasOwnProperty.call(kinds, kind) ? (kinds[kind] ?? null) : null;
}

/** Something is there, also an empty text. */
export const isGiven = (value: unknown): boolean => value !== undefined && value !== null;

/** What of `needs` is missing in a step; its fields stand beside the kind or under `options`. */
export function missingIn(step: Raw, needs: StepNeeds): string[] {
  const options = own(step, "options");
  // The options as a whole are an ingredient or a formula: what is in them is not known here
  if (options !== undefined && !isPlainRecord(options)) return [];
  const values: Raw = { ...step, ...(isPlainRecord(options) ? options : {}) };

  const isThere = (field: string) =>
    isGiven(own(values, field)) || (field in values && needs.mayBeNull?.includes(field) === true);

  const missing = needs.fields.filter((field) => !isThere(field));
  // Compared with an attribute, HA takes any value, also none (`state: null`)
  const isAnyState = isGiven(own(values, "attribute")) && "state" in values;
  const fields = isAnyState ? missing.filter((field) => field !== "state") : missing;

  const oneOf = needs.oneOf ?? [];
  if (oneOf.length > 0 && !oneOf.some(isThere)) {
    fields.push(oneOf[0] ?? "");
  }
  const hasTarget = isGiven(own(step, "target")) || isGiven(own(values, "entity_id"));
  if (needs.hasTarget && !hasTarget) fields.push("target");
  return fields;
}

/** An object that is no ingredient. */
export const isPlainRecord = (value: unknown): value is Raw =>
  isRecord(value) && !isInputRef(value);

/** What of HA's catalog counts here: its trigger and condition kinds with their fields. */
export type NeedsCatalog = Record<
  "triggers" | "conditions",
  Record<
    string,
    { fields?: Record<string, { required?: boolean; default?: unknown }>; target?: unknown }
  >
>;

/** What HA says itself a kind cannot do without: required fields without a default, its target. */
export function catalogNeeds(
  catalog: NeedsCatalog | null,
): (section: StepSection, kind: string) => StepNeeds | null {
  return (section, kind) => {
    if (catalog === null || section === STEP_SECTION.action) return null;
    const entry = own(catalog[section === STEP_SECTION.trigger ? "triggers" : "conditions"], kind);
    if (!entry) return null;
    const { fields, target } = entry as NeedsCatalog["triggers"][string];
    const needed = Object.entries(fields ?? {}).filter(
      ([, f]) => f.required && f.default === undefined,
    );

    return { fields: needed.map(([name]) => name), hasTarget: Boolean(target) };
  };
}
