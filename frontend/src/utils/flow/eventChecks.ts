import type { ConfigPath, DisplayBlock, DisplayFlow, FlowChange } from "@/types/editor";

import { EVENT_RECEIVED } from "./entityBlocks";
import type { EventCombo } from "./eventValues";

type Raw = Record<string, unknown>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asList = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value;
  return value === undefined || value === null ? [] : [value];
};

/**
 * What the user picked for a kind of event with values (0.17.0, Fund 18, form b):
 * - `every`: only the trigger, it says it comes for every value;
 * - `combo`: the trigger with HA's trigger ID, and in "Dann" a Wenn / Dann that checks the values;
 * - `later`: the same with empty values ("Wert fehlt") for the user to fill in.
 */
export type EventCheck =
  { kind: "every" } | { kind: "combo"; combo: EventCombo } | { kind: "later"; keys: string[] };

export type EventCheckPlan =
  /** Nothing to do: the trigger (`every`) or this very check is there already. */
  | { kind: "exists"; blockId: string; isTrigger: boolean }
  | {
      kind: "changes";
      changes: FlowChange[];
      /** The block to show: the new Wenn / Dann, else the trigger. */
      flashId: string;
      isTriggerNew: boolean;
    };

/** The one entity of a trigger's target, or null when it names none or several. */
function targetEntity(raw: Raw): string | null {
  const target = isRecord(raw.target) ? raw.target : {};
  const ids = asList(target.entity_id);

  return ids.length === 1 && typeof ids[0] === "string" ? ids[0] : null;
}

/** HA's "Ereignis empfangen" for exactly this entity and this one kind. */
export function isEventTriggerFor({
  raw,
  entityId,
  eventType,
}: {
  raw: unknown;
  entityId: string;
  eventType: string;
}): boolean {
  if (!isRecord(raw) || raw.trigger !== EVENT_RECEIVED) return false;
  const options = isRecord(raw.options) ? raw.options : {};
  const types = asList(options.event_type);

  return targetEntity(raw) === entityId && types.length === 1 && types[0] === eventType;
}

/** The entity and kinds of an "Ereignis empfangen" trigger; null for every other block. */
export function eventTriggerOf(raw: unknown): { entityId: string; types: string[] } | null {
  if (!isRecord(raw) || raw.trigger !== EVENT_RECEIVED) return null;
  const entityId = targetEntity(raw);
  const options = isRecord(raw.options) ? raw.options : {};
  const types = asList(options.event_type).filter(
    (type): type is string => typeof type === "string",
  );

  return entityId ? { entityId, types } : null;
}

/** Every block of a list and of its branches, depth first. */
export function allBlocks(blocks: readonly DisplayBlock[]): DisplayBlock[] {
  return blocks.flatMap((block) => [
    block,
    ...block.branches.flatMap((branch) => allBlocks(branch.blocks)),
  ]);
}

/** The ID of a trigger block ("button_up"); null for none or an empty one. */
export const triggerIdOf = (raw: unknown): string | null =>
  isRecord(raw) && typeof raw.id === "string" && raw.id !== "" ? raw.id : null;

/** Does this condition ask for that trigger ID ("Auslöser ist …")? */
function isTriggerCondition(raw: unknown, triggerId: string): boolean {
  if (!isRecord(raw) || raw.condition !== "trigger") return false;

  return asList(raw.id).includes(triggerId);
}

/**
 * The values a Wenn / Dann checks for this trigger: its state conditions on the entity's
 * attributes, as attribute → value ("" while missing). Null for a block that is no such check.
 */
export function checkedCombo({
  raw,
  triggerId,
  entityId,
}: {
  raw: unknown;
  triggerId: string;
  entityId: string;
}): EventCombo | null {
  if (!isRecord(raw)) return null;
  const conditions = asList(raw.if);
  if (!conditions.some((condition) => isTriggerCondition(condition, triggerId))) return null;

  const combo: EventCombo = {};
  for (const condition of conditions) {
    if (!isRecord(condition) || condition.condition !== "state") continue;
    if (typeof condition.attribute !== "string") continue;
    const entities = asList(condition.entity_id);
    if (entities.length !== 1 || entities[0] !== entityId) continue;
    combo[condition.attribute] = typeof condition.state === "string" ? condition.state : "";
  }

  return Object.keys(combo).length > 0 ? combo : null;
}

/** Every check of this trigger in "Dann", with its block, in the order of the flow. */
export function checksOf({
  actions,
  triggerId,
  entityId,
}: {
  actions: readonly DisplayBlock[];
  triggerId: string;
  entityId: string;
}): { blockId: string; combo: EventCombo }[] {
  return allBlocks(actions).flatMap((block) => {
    const combo = checkedCombo({ raw: block.raw, triggerId, entityId });
    return combo ? [{ blockId: block.id, combo }] : [];
  });
}

const sameCombo = (first: EventCombo, second: EventCombo): boolean =>
  Object.keys(first).length === Object.keys(second).length &&
  Object.entries(first).every(([key, value]) => second[key] === value);

/** A trigger ID no other trigger of the flow has: "Living room dimmer · press_release", then " 2" … */
function freeTriggerId({
  base,
  triggers,
}: {
  base: string;
  triggers: readonly DisplayBlock[];
}): string {
  const taken = new Set(triggers.map((block) => triggerIdOf(block.raw)).filter(Boolean));
  if (!taken.has(base)) return base;

  let number = 2;
  while (taken.has(`${base} ${number}`)) number += 1;
  return `${base} ${number}`;
}

export type PlanEventCheckOptions = {
  flow: DisplayFlow;
  entityId: string;
  eventType: string;
  check: EventCheck;
  /** Starts a new trigger ID: the device's name, else the entity's. */
  name: string;
};

/**
 * What one pick changes in the flow (form b): one trigger per kind ("Ereignis empfangen" with HA's
 * trigger ID; two triggers on one event would both fire), and in "Dann" a Wenn / Dann per checked
 * value, with an empty "Dann" for the user's own steps. A second value of the same kind adds a
 * Wenn / Dann, not a trigger. Only HA's own fields: it runs without HomeAce.
 */
export function planEventCheck({
  flow,
  entityId,
  eventType,
  check,
  name,
}: PlanEventCheckOptions): EventCheckPlan {
  const triggers = flow.triggers;
  const triggerList: ConfigPath = flow.add.triggers.listPath;
  const found = triggers.find((block) =>
    isEventTriggerFor({ raw: block.raw, entityId, eventType }),
  );
  const newTriggerId = [...triggerList, triggers.length].join(".");

  // Only the trigger: one per kind
  if (check.kind === "every") {
    if (found) return { kind: "exists", blockId: found.id, isTrigger: true };
    return {
      kind: "changes",
      changes: [
        { type: "insert", listPath: triggerList, item: eventTrigger({ entityId, eventType }) },
      ],
      flashId: newTriggerId,
      isTriggerNew: true,
    };
  }

  // The trigger with its ID: found, given one, or new
  const changes: FlowChange[] = [];
  let triggerId = found ? triggerIdOf(found.raw) : null;
  if (!triggerId) {
    triggerId = freeTriggerId({ base: `${name} · ${eventType}`, triggers });
    if (found) {
      const { listPath, index } = found.position;
      changes.push({ type: "set", path: [...listPath, index, "id"], value: triggerId });
    } else {
      const item = { ...eventTrigger({ entityId, eventType }), id: triggerId };
      changes.push({ type: "insert", listPath: triggerList, item });
    }
  }

  // The same check twice says nothing new
  const combo =
    check.kind === "combo" ? check.combo : Object.fromEntries(check.keys.map((key) => [key, ""]));
  if (check.kind === "combo") {
    const same = checksOf({ actions: flow.actions, triggerId, entityId }).find((item) =>
      sameCombo(item.combo, combo),
    );
    if (same) return { kind: "exists", blockId: same.blockId, isTrigger: false };
  }

  const actionList: ConfigPath = flow.add.actions.listPath;
  changes.push({
    type: "insert",
    listPath: actionList,
    item: {
      if: [
        { condition: "trigger", id: triggerId },
        ...Object.entries(combo).map(([attribute, state]) => ({
          condition: "state",
          entity_id: entityId,
          attribute,
          state,
        })),
      ],
      // HA itself names the branch of an if block "then"; this is real HA config.
      // oxlint-disable-next-line unicorn/no-thenable
      then: [],
    },
  });

  return {
    kind: "changes",
    changes,
    flashId: [...actionList, flow.actions.length].join("."),
    isTriggerNew: !found,
  };
}

function eventTrigger({ entityId, eventType }: { entityId: string; eventType: string }): Raw {
  return {
    trigger: EVENT_RECEIVED,
    target: { entity_id: entityId },
    options: { event_type: [eventType] },
  };
}
