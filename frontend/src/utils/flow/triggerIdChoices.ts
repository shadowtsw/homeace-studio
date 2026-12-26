import { ENTITY_ID } from "@/core/entityId";
import type {
  ChoiceOption,
  ConfigPath,
  DisplayFlow,
  FlowChange,
  TriggerIdRole,
} from "@/types/editor";
import { asList } from "@/utils/list";
import { asRecord } from "@/utils/record";

import { EVENT_RECEIVED } from "./entityBlocks";
import { freeTriggerId, ownTriggerId } from "./ownTriggerIds";
import { fieldsOf } from "./toDisplayFlow/optionsPlace";
import {
  askedOf,
  asksInDefaults,
  triggerConditionsIn,
  triggerEntries,
  type TriggerEntry,
} from "./toDisplayFlow/triggerIds";
import { askedAfter, type TriggerIdRename } from "./triggerIdRename";
import { isTemplate } from "./valueEditors";

/**
 * Picking the triggers of an "Ausgelöst durch" by their sentences, and what follows in the same
 * change (0.17.0, G2): a picked trigger without an ID gets one in HomeAce's form ("Flur Bewegung ·
 * on", like Fund 18), a trigger's new ID goes into every "Ausgelöst durch" that asked for the old
 * one. Both work on the flow shown at the moment of the click, so a change from HA in between
 * counts. Formulas are never rewritten (review K1).
 */

/** The name an event entity gives a trigger ID: its device's, as the checks of Fund 18 give it. */
export type TriggerIdNameOf = (entityId: string) => string | null;

export type TriggerIdChoiceTexts = {
  /** The second line of a trigger with an ID: „ID „Flur Bewegung · on““. */
  has: (id: string) => string;
  /** The second line of one without: „bekommt die ID „Flur Bewegung · on““. */
  gets: (id: string) => string;
  /** Said of a trigger that is switched off. */
  disabled: string;
  /** Why a blueprint's place for own triggers cannot be picked. */
  place: string;
};

/** Kinds whose value part is one field of the trigger, as HA writes it. */
const VALUE_FIELD: Record<string, string> = {
  state: "to",
  time: "at",
  sun: "event",
  homeassistant: "event",
  zone: "event",
  calendar: "event",
  geo_location: "event",
  persistent_notification: "update_type",
  event: "event_type",
  device: "type",
};
const LIMITS = ["above", "below"] as const;
const KIND_SEPARATOR = ".";

/** One value as a part of an ID; null for a formula, a list of several, or nothing. */
function valueText(value: unknown): string | null {
  const [only, ...rest] = asList(value);
  if (rest.length > 0) return null;
  if (typeof only === "number") return String(only);
  if (typeof only !== "string" || only === "" || isTemplate(only)) return null;

  return only;
}

/** What the trigger waits for, as HA writes it: "on", "07:00:00", "sunset", "above 20". */
export function valuePart(raw: Record<string, unknown>, kind: string): string | null {
  const fields = fieldsOf(raw);
  if (kind === "numeric_state") {
    const limits = LIMITS.flatMap((limit) => {
      const value = valueText(fields[limit]);
      // A limit given by an entity says nothing short; "20.5" is a number (Session 108, finding 8)
      return value === null || ENTITY_ID.test(value) ? [] : [`${limit} ${value}`];
    });
    return limits.length > 0 ? limits.join(" ") : null;
  }
  if (kind === EVENT_RECEIVED) return valueText(asRecord(raw.options).event_type);
  const field = VALUE_FIELD[kind];
  if (field) {
    const value = valueText(fields[field]);
    // A time of a helper is named by the helper already
    return kind === "time" && value !== null && ENTITY_ID.test(value) ? null : value;
  }

  // A kind of HA's catalog: what comes after its domain ("zone.entered" → "entered")
  const [, ...rest] = kind.split(KIND_SEPARATOR);
  return rest.length > 0 ? rest.join(KIND_SEPARATOR) : null;
}

/**
 * The name part: the trigger's one entity as its sentence names it (an event entity by its device,
 * Fund 18), else its kind as HA writes it ("time", "sun", "zone" of "zone.entered").
 */
function namePart({
  entry,
  kind,
  nameOf,
}: {
  entry: TriggerEntry;
  kind: string;
  nameOf?: TriggerIdNameOf;
}): string {
  const entities = entry.block.chips.filter((chip) => chip.kind === "entity" && !chip.isMissing);
  const [one] = entities;
  if (entities.length === 1 && one && (one.items?.length ?? 0) <= 1) {
    const entityId = typeof one.edit?.value === "string" ? one.edit.value : null;
    const deviceName = kind === EVENT_RECEIVED && entityId ? nameOf?.(entityId) : null;
    return deviceName || one.text;
  }

  return kind.split(KIND_SEPARATOR)[0] || kind;
}

/** The ID a trigger without one gets: "Name · Wert", or the name alone. */
function idFor({ entry, nameOf }: { entry: TriggerEntry; nameOf?: TriggerIdNameOf }): string {
  const raw = asRecord(entry.block.raw);
  const kind = String(raw.trigger ?? raw.platform ?? "");
  const name = namePart({ entry, kind, nameOf });
  const value = valuePart(raw, kind);

  return value === null ? name : ownTriggerId({ name, eventType: value });
}

/** The IDs every "Ausgelöst durch" of the flow asks for, those in a place's default too. */
const askedInFlow = (flow: DisplayFlow): Set<string> =>
  new Set(
    [
      ...triggerConditionsIn([...flow.conditions, ...flow.actions]),
      ...asksInDefaults(flow.triggerIdUse),
    ].flatMap((ask) => askedOf(ask.value)),
  );

type TriggerIdPick = {
  entry: TriggerEntry;
  value: string;
  isNew: boolean;
  /** A blueprint's place for own triggers: shown, never picked; its `value` is no ID. */
  isPlace?: boolean;
};

/** Tells a place's line apart from every ID. */
const PLACE_VALUE = "homeace_place:";

/**
 * What each trigger is picked as: its ID; its number where a condition asks for that already;
 * else the ID it would get, free among every ID of the flow. A blueprint's place for own triggers
 * gets none: whoever fills it picks the triggers, and an ID written at the place would go nowhere
 * (Session 110, finding 3).
 */
export function triggerIdPicks({
  flow,
  nameOf,
}: {
  flow: DisplayFlow;
  nameOf?: TriggerIdNameOf;
}): TriggerIdPick[] {
  // A trigger whose ID cannot be read here (an ingredient) is not offered
  const entries = triggerEntries(flow.triggers);
  const asked = askedInFlow(flow);
  const taken = new Set([...entries.flatMap((entry) => entry.id ?? []), ...asked]);

  return entries.flatMap((entry): TriggerIdPick[] => {
    if (entry.id === null) return [];
    if (entry.ownId !== null || asked.has(entry.id)) {
      return [{ entry, value: entry.id, isNew: false }];
    }
    const { slot } = entry.block;
    if (slot) return [{ entry, value: PLACE_VALUE + slot, isNew: false, isPlace: true }];
    const value = freeTriggerId({ base: idFor({ entry, nameOf }), taken });
    taken.add(value);
    return [{ entry, value, isNew: true }];
  });
}

/** The lines of the choice: one per ID, named by the sentences of its triggers. */
export function triggerIdOptions({
  flow,
  nameOf,
  texts,
}: {
  flow: DisplayFlow;
  nameOf?: TriggerIdNameOf;
  texts: TriggerIdChoiceTexts;
}): ChoiceOption[] {
  type Line = { sentences: string[]; isNew: boolean; isOff: boolean; isPlace: boolean };
  const byValue = new Map<string, Line>();
  for (const { entry, value, isNew, isPlace = false } of triggerIdPicks({ flow, nameOf })) {
    const line = byValue.get(value) ?? { sentences: [], isNew, isOff: true, isPlace };
    line.sentences.push(entry.sentence);
    line.isOff &&= entry.block.isDisabled;
    byValue.set(value, line);
  }

  return [...byValue].map(([value, line]) => ({
    value,
    // Triggers that share an ID are picked together, as HA asks for them together
    label: line.sentences.join(" / "),
    sub: line.isPlace
      ? texts.place
      : [line.isNew ? texts.gets(value) : texts.has(value), line.isOff ? texts.disabled : ""]
          .filter(Boolean)
          .join(" · "),
    isSubPlain: true,
    isDisabled: line.isPlace,
  }));
}

/**
 * The changes that follow the value of an edit about trigger IDs, and the places of the IDs that
 * were given (they light up).
 */
export function triggerIdChanges({
  role,
  value,
  flow,
  nameOf,
}: {
  role: TriggerIdRole;
  value: unknown;
  flow: DisplayFlow;
  nameOf?: TriggerIdNameOf;
}): { changes: FlowChange[]; given: ConfigPath[] } {
  if (role.kind === "condition") {
    const picked = new Set(askedOf(value));
    const given = triggerIdPicks({ flow, nameOf }).filter(
      (pick) => pick.isNew && picked.has(pick.value),
    );
    return {
      changes: given.map(({ entry, value: id }) => ({
        type: "set",
        path: [...entry.path, "id"],
        value: id,
      })),
      given: given.map(({ entry }) => [...entry.path, "id"]),
    };
  }

  const { triggerPath, from } = role;
  const to = typeof value === "number" ? String(value) : value;
  if (typeof to !== "string" || to === "" || to === from) return { changes: [], given: [] };

  return {
    changes: followingConditions({ flow, triggerPath, from, to }),
    given: [[...triggerPath, "id"]],
  };
}

/**
 * Every "Ausgelöst durch" shown that asked for the old ID asks for the new one. Where another
 * trigger keeps the old ID, the condition asks for both, so it still lets the same triggers through.
 * Those in the default of a blueprint's place follow with the ID itself (`placeTriggerIds.ts`).
 */
function followingConditions({
  flow,
  triggerPath,
  from,
  to,
}: {
  flow: DisplayFlow;
  triggerPath: ConfigPath;
  from: string;
  to: string;
}): FlowChange[] {
  const place = triggerPath.join(KIND_SEPARATOR);
  const isShared = triggerEntries(flow.triggers).some(
    (entry) => entry.id === from && entry.path.join(KIND_SEPARATOR) !== place,
  );
  const rename: TriggerIdRename = { from, to, isShared };

  return triggerConditionsIn([...flow.conditions, ...flow.actions]).flatMap(
    ({ path, value }): FlowChange[] => {
      const next = askedAfter({ value, rename });
      return next === value ? [] : [{ type: "set", path: [...path, "id"], value: next }];
    },
  );
}
