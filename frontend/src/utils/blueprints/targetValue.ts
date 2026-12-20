import { isEmptyTarget, TARGET_KEYS } from "@/core/blueprints/import/selectors";
import { isEmptyValue, isRecord, type Raw } from "@/core/blueprints/import/tree";
import type { TargetNames } from "@/utils/flow/toDisplayFlow/context";
import { asList } from "@/utils/list";
import { asRecord } from "@/utils/record";

/**
 * The value of a target while filling in a blueprint: HA keeps entities, devices, areas, floors and
 * labels under a key each, as one ID or a list. The list column offers entities, so only
 * `entity_id` ever changes here; everything else stays as HA has it (0.17.1, review finding 1: an
 * area came back as an entity, a label was gone).
 */

/** The value as a target; an entity or a list of them alone counts as its entities. */
const targetOf = (value: unknown): Raw => (isRecord(value) ? value : { entity_id: value });

const idsOf = (target: Raw): unknown[] =>
  asList(target.entity_id).filter((id) => !isEmptyValue(id));

/** The entities a target names one by one; not those behind an area or a label. */
export function targetEntityIds(value: unknown): string[] {
  return idsOf(targetOf(value)).filter((id): id is string => typeof id === "string");
}

/** Without the keys that hold nothing; what is no key of a target stays (`exclude`). */
function withEntities(target: Raw, entityIds: unknown[]): Raw {
  const keys: readonly string[] = TARGET_KEYS;
  const changed = { ...target, entity_id: entityIds };
  return Object.fromEntries(
    Object.entries(changed).filter(([key, value]) => !keys.includes(key) || !isEmptyValue(value)),
  );
}

/** The target with one more entity. */
export function targetWith({ value, entityId }: { value: unknown; entityId: string }): Raw {
  const target = targetOf(value);
  const ids = idsOf(target);
  return withEntities(target, ids.includes(entityId) ? ids : [...ids, entityId]);
}

/** The target without this entity; undefined once it names nothing (HA then takes the default). */
export function targetWithout({
  value,
  entityId,
}: {
  value: unknown;
  entityId: string;
}): Raw | undefined {
  const target = targetOf(value);
  const left = withEntities(
    target,
    idsOf(target).filter((id) => id !== entityId),
  );
  return isEmptyTarget(left) ? undefined : left;
}

export type TargetWords = {
  /** Entities, devices and areas by ID. */
  names: Record<string, string>;
  /** Floors and labels have names of their own: a label may have the ID of an area. */
  targetNames: TargetNames;
};

/** Everything a target names, by name; an ID without one as it is. */
export function targetNameList({
  value,
  names,
  targetNames,
}: TargetWords & { value: unknown }): string[] {
  const target = targetOf(value);
  const namesAt: Record<(typeof TARGET_KEYS)[number], Record<string, string>> = {
    entity_id: names,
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
