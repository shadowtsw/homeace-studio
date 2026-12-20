import type { FlowChange } from "@/types/editor";
import { isSameData } from "@/utils/drafts";
import { asList } from "@/utils/list";
import { isRecord } from "@/utils/record";

import { getAtPath } from "./configPath";
import { applyFlowChange } from "./flowChanges";
import { putBackChange, removedPartOf, type RemovedPart } from "./removedPart";
import { askedOf, isTriggerCondition, ownIdOf } from "./toDisplayFlow/triggerIds";
import { flatTriggerConfigs } from "./toDisplayFlow/triggers";
import { TRIGGER_KEYS } from "./triggerCopy";

type Config = Record<string, unknown>;

/**
 * "Rückgängig" after "Löschen" (0.17.1) for one removed part: puts it back where it belongs now
 * (`part`, null once its surroundings are gone) and answers the place and the flow afterwards. Null
 * when it does not go cleanly: then nothing changed. `expected`: the flow after the last change the
 * undo store heard of. `isSending`: the flow without the part is on its way to HA right now.
 */
export type PutBack = (options: {
  part: RemovedPart | null;
  expected: unknown;
  isSending?: boolean;
}) => { part: RemovedPart; now: unknown } | null;

/**
 * `PutBack` for a flow kept as one config (an automation, the own steps of a place). Nothing changed
 * since: the config is exactly the one before, so "unsaved" is right too. Else only the part goes
 * back, everything done since stays.
 */
export function configPutBack({
  change,
  before,
  after,
  read,
  write,
}: {
  /** The change that removed it, and the config before and after. */
  change: FlowChange;
  before: Config;
  after: Config;
  read: () => Config | null;
  write: (config: Config) => void;
}): PutBack {
  return ({ part, expected }) => {
    const now = read();
    const removed = removedPartOf(change);
    if (!now || !removed) return null;
    if (isSameData(now, after)) {
      write(before);
      return { part: removed, now: before };
    }
    if (!part || !isSameData(now, expected)) return null;
    const value = getAtPath({ root: before, path: removed.path });
    if (!hasRoomFor({ config: now, part }) || hasNewIds({ value, part, after, now })) return null;
    const next = applyFlowChange({ config: now, change: putBackChange(part, value) });
    write(next);
    return { part, now: next };
  };
}

/** Its surroundings are still there, and where "Sonst" was nothing new stands. */
export function hasRoomFor({ config, part }: { config: Config; part: RemovedPart }): boolean {
  if (part.kind === "key") {
    const owner = getAtPath({ root: config, path: part.path.slice(0, -1) });
    return isRecord(owner) && asList(getAtPath({ root: config, path: part.path })).length === 0;
  }
  const listPath = part.path.slice(0, -1);
  const owner = getAtPath({ root: config, path: listPath.slice(0, -1) });
  const list = asList(getAtPath({ root: config, path: listPath }));
  return owner !== undefined && Number(part.path.at(-1)) <= list.length;
}

/**
 * Trigger IDs changed since the part went: it would ask for an ID that has a new name now, or bring
 * one another trigger has taken. A trigger that was deleted since is no such case.
 */
export function hasNewIds({
  value,
  part,
  after,
  now,
}: {
  value: unknown;
  part: RemovedPart;
  after: Config;
  now: Config;
}): boolean {
  const was = triggerIdsOf(after);
  const is = triggerIdsOf(now);
  const added = is.filter((id) => !was.includes(id));
  if (added.length === 0) return false;

  const own = TRIGGER_KEYS.has(part.path[0]) ? idsOf(value) : [];
  return (
    askedIn(value).some((id) => was.includes(id) && !is.includes(id)) ||
    own.some((id) => added.includes(id))
  );
}

const idsOf = (triggers: unknown): string[] =>
  flatTriggerConfigs(triggers).flatMap((trigger) => ownIdOf(trigger) ?? []);

const triggerIdsOf = (config: Config): string[] =>
  [...TRIGGER_KEYS].flatMap((key) => idsOf(config[String(key)]));

/** The IDs every "Ausgelöst durch" in a part asks for, at any depth. */
function askedIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(askedIn);
  if (!isRecord(value)) return [];
  const own = isTriggerCondition(value) ? askedOf(value.id) : [];
  return [...own, ...Object.values(value).flatMap(askedIn)];
}
