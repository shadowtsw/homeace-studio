import type { HomeFacts } from "@/core/blueprints/form/formModel";
import { isEmptyTarget, TARGET_KEYS } from "@/core/blueprints/import/selectors";
import { isEmptyValue, isRecord, type Raw } from "@/core/blueprints/import/tree";
import { isMatchWord, withMatchWords, type MatchWords } from "@/utils/flow/entityMatch";
import type { TargetNames } from "@/utils/flow/toDisplayFlow/context";
import { asList } from "@/utils/list";
import { asRecord } from "@/utils/record";

/**
 * The value of a target while filling in a blueprint: HA keeps entities, devices, areas, floors and
 * labels under a key each, as one ID or a list. The list column offers entities, devices and areas
 * (0.17.3, Fund 59), so a click or a drop changes only `entity_id`, `device_id` or `area_id`, one
 * ID at a time; everything else stays as HA has it (0.17.1, review finding 1: an area came back as
 * an entity, a label was gone).
 */

/** The keys the list column has rows for. */
export type TargetPartKey = "entity_id" | "device_id" | "area_id";

/** What a row of the fill list is, and what a tile is given. */
export type ThingKind = "entity" | "device" | "area";

/** The key of a target a kind of row changes. */
export const TARGET_KEY_OF: Record<ThingKind, TargetPartKey> = {
  entity: "entity_id",
  device: "device_id",
  area: "area_id",
};

/** The value as a target; an entity or a list of them alone counts as its entities. */
const targetOf = (value: unknown): Raw => (isRecord(value) ? value : { entity_id: value });

const idsOf = (target: Raw, key: TargetPartKey): unknown[] =>
  asList(target[key]).filter((id) => !isEmptyValue(id));

/** The IDs a target names under one key; of `entity_id` the entities one by one, not those behind an area. */
export function targetIdsAt(value: unknown, key: TargetPartKey): string[] {
  return idsOf(targetOf(value), key).filter((id): id is string => typeof id === "string");
}

/** The entities a target names one by one; not those behind an area or a label. */
export function targetEntityIds(value: unknown): string[] {
  return targetIdsAt(value, "entity_id");
}

/**
 * The one entity a value names and nothing else (no second entity, device, area, floor, label,
 * match word or "exclude"): then a tile shows exactly that entity's name. null for any other value.
 */
export function soleEntityId(value: unknown): string | null {
  const target = targetOf(value);
  const [id, ...more] = targetEntityIds(target);
  const hasRest = Object.entries(target).some(
    ([name, part]) => name !== "entity_id" && !isEmptyValue(part),
  );

  return id && more.length === 0 && !hasRest ? id : null;
}

/** Without the keys that hold nothing; what is no key of a target stays (`exclude`). */
function withIds(target: Raw, key: TargetPartKey, ids: unknown[]): Raw {
  const keys: readonly string[] = TARGET_KEYS;
  const changed = { ...target, [key]: ids };
  return Object.fromEntries(
    Object.entries(changed).filter(([name, value]) => !keys.includes(name) || !isEmptyValue(value)),
  );
}

/**
 * IDs with one more: HA reads `all` and `none` only alone (`cv.comp_entity_ids`), so an entity
 * takes their place, as in the picker (Fund 64; the fill list and a drop on a tile, Fund 102), and
 * a word put in replaces the entities.
 */
export function withEntityId(ids: readonly unknown[], id: string): unknown[] {
  if (ids.includes(id)) return [...ids];
  if (isMatchWord(id)) return [id];
  return [...ids.filter((item) => !holdsMatchWord(item)), id];
}

/** HA's `all` or `none` in a value: a target's `entity_id`, an ID or a list of IDs. */
export function holdsMatchWord(value: unknown): boolean {
  const ids = isRecord(value) ? value.entity_id : value;
  return asList(ids).some((id) => typeof id === "string" && isMatchWord(id));
}

/** The target with one more entity, device or area (`key`). */
export function targetWith({
  value,
  key,
  id,
}: {
  value: unknown;
  key: TargetPartKey;
  id: string;
}): Raw {
  const target = targetOf(value);
  const ids = idsOf(target, key);
  if (key === "entity_id") return withIds(target, key, withEntityId(ids, id));
  return withIds(target, key, ids.includes(id) ? ids : [...ids, id]);
}

/** The target without this one; undefined once it names nothing (HA then takes the default). */
export function targetWithout({
  value,
  key,
  id,
}: {
  value: unknown;
  key: TargetPartKey;
  id: string;
}): Raw | undefined {
  const target = targetOf(value);
  const left = withIds(
    target,
    key,
    idsOf(target, key).filter((item) => item !== id),
  );
  return isEmptyTarget(left) ? undefined : left;
}

export type TargetWords = {
  /** Entities, devices and areas by ID. */
  names: Record<string, string>;
  /** Floors and labels have names of their own: a label may have the ID of an area. */
  targetNames: TargetNames;
  /** HA's `all` and `none` in the app's words (Session 140); else as they are. */
  matchWords?: MatchWords;
};

/** Everything a target names, by name; an ID without one as it is. */
export function targetNameList({
  value,
  names,
  targetNames,
  matchWords,
}: TargetWords & { value: unknown }): string[] {
  const target = targetOf(value);
  const namesAt: Record<(typeof TARGET_KEYS)[number], Record<string, string>> = {
    entity_id: withMatchWords(names, matchWords),
    device_id: names,
    area_id: names,
    floor_id: targetNames.floors,
    label_id: targetNames.labels,
  };
  return TARGET_KEYS.flatMap((key) =>
    asList(target[key])
      .filter((id): id is string => typeof id === "string" && id !== "")
      .map((id) => namesAt[key][id] ?? id),
  );
}

/** What a target leaves out (`exclude`, HA 2026.11), with the keys of a target, by name. */
export function excludedNameList({ value, ...words }: TargetWords & { value: unknown }): string[] {
  const exclude = isRecord(value) ? asRecord(value.exclude) : {};
  return targetNameList({ value: exclude, ...words });
}

/** What a target names that the list column has no row for, by kind. */
export type TargetRest = {
  floors: string[];
  labels: string[];
  /** The target's `exclude`, as HA has it. */
  exclude: Raw;
  /** Entities, devices and areas the home does not know (any more). */
  unknown: { key: TargetPartKey; id: string }[];
};

/**
 * The parts of a target the list cannot offer as a row (0.17.3, Fund 59): floors, labels, what it
 * leaves out, and IDs the home does not know. They stay in the value; the list names them, so
 * nothing in it goes unseen. Null when there is none.
 */
export function targetRestOf({
  value,
  home,
}: {
  value: unknown;
  home: HomeFacts;
}): TargetRest | null {
  if (!isRecord(value)) return null;
  const known: Record<TargetPartKey, (id: string) => boolean> = {
    entity_id: (id) => home.entities.some((entity) => entity.entityId === id),
    device_id: (id) => home.devices.some((device) => device.id === id),
    area_id: (id) => home.areaIds.includes(id),
  };
  const keys: TargetPartKey[] = ["entity_id", "device_id", "area_id"];
  const rest: TargetRest = {
    floors: asList(value.floor_id).filter(
      (id): id is string => typeof id === "string" && id !== "",
    ),
    labels: asList(value.label_id).filter(
      (id): id is string => typeof id === "string" && id !== "",
    ),
    exclude: asRecord(value.exclude),
    unknown: keys.flatMap((key) =>
      targetIdsAt(value, key)
        .filter((id) => !known[key](id))
        .map((id) => ({ key, id })),
    ),
  };
  const hasExclude = !isEmptyTarget(rest.exclude);
  const isNone = !rest.floors.length && !rest.labels.length && !hasExclude && !rest.unknown.length;
  return isNone ? null : rest;
}
