import type { ConfigPath, FlowChange } from "@/types/editor";
import { asList } from "@/utils/list";
import { asRecord, isRecord } from "@/utils/record";

import { getAtPath } from "./configPath";
import { isTriggerCondition, ownIdOf } from "./toDisplayFlow/triggerIds";
import { flatTriggerConfigs } from "./toDisplayFlow/triggers";
import { TRIGGER_KEYS } from "./triggerCopy";

/**
 * A trigger's new ID and what asks for it: the one rule of which IDs an "Ausgelöst durch" asks for
 * afterwards, for the flow shown (`triggerIdChoices.ts`) and for steps it does not show (the default
 * of a blueprint's place, `placeTriggerIds.ts`).
 */
export type TriggerIdRename = {
  from: string;
  to: string;
  /** Another trigger keeps the old ID: the conditions ask for both, so they let the same through. */
  isShared: boolean;
};

const ID_FIELD = "id";

/** What a condition asks for after the rename; the same value when it never asked for the old ID. */
export function askedAfter({ value, rename }: { value: unknown; rename: TriggerIdRename }) {
  const { from, to, isShared } = rename;
  const isOld = (id: unknown): boolean =>
    (typeof id === "string" || typeof id === "number") && String(id) === from;
  const ids = asList(value);
  if (!ids.some(isOld)) return value;
  const replaced = isShared ? [...ids, to] : ids.map((id) => (isOld(id) ? to : id));
  const next = [...new Set(replaced)];

  return Array.isArray(value) || next.length > 1 ? next : next[0];
}

/** Steps with the rename in every "Ausgelöst durch", at any depth. */
export function renamedSteps(steps: unknown, rename: TriggerIdRename): unknown {
  if (Array.isArray(steps)) return steps.map((item) => renamedSteps(item, rename));
  if (!isRecord(steps)) return steps;
  const asks = isTriggerCondition(steps) && steps.id !== undefined;

  return Object.fromEntries(
    Object.entries(steps).map(([key, item]) => [
      key,
      asks && key === ID_FIELD ? askedAfter({ value: item, rename }) : renamedSteps(item, rename),
    ]),
  );
}

/**
 * One value of a step with all renames in turn: the ID itself where the step (`holder`) is an
 * "Ausgelöst durch", else whatever steps the value holds.
 */
export function renamedIn({
  value,
  key,
  holder,
  renames,
}: {
  value: unknown;
  key: string;
  holder: Record<string, unknown>;
  renames: readonly TriggerIdRename[];
}): unknown {
  const isAsked = key === ID_FIELD && isTriggerCondition(holder);
  return renames.reduce<unknown>(
    (last, rename) => (isAsked ? askedAfter({ value: last, rename }) : renamedSteps(last, rename)),
    value,
  );
}

/**
 * The rename a change of the flow editor makes: a trigger gets another ID, or its first one (then
 * its number was its ID). Null for every other change, and for an ID taken away.
 */
export function triggerIdRenameOf({
  config,
  change,
}: {
  /** The flow before the change. */
  config: Record<string, unknown>;
  change: FlowChange;
}): TriggerIdRename | null {
  if (change.type !== "set" || change.path.at(-1) !== ID_FIELD) return null;
  const [section] = change.path;
  if (!TRIGGER_KEYS.has(section)) return null;
  const triggerPath: ConfigPath = change.path.slice(0, -1);
  const triggers = flatTriggerConfigs(config[String(section)]);
  const index = triggers.indexOf(getAtPath({ root: config, path: triggerPath }));
  if (index === -1) return null;

  // As `triggerEntries` reads it: its own ID, its number without one, none where it cannot be read
  const idAt = (at: number): string | null =>
    ownIdOf(triggers[at]) ?? (asRecord(triggers[at]).id === undefined ? String(at) : null);
  const from = idAt(index);
  const to = ownIdOf({ id: change.value });
  if (from === null || to === null || to === from) return null;

  return { from, to, isShared: triggers.some((_, at) => at !== index && idAt(at) === from) };
}
