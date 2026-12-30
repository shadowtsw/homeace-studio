import type { EntityOption, StateSource, ValueEditor } from "@/types/editor";

type NumberEditor = Extract<ValueEditor, { type: "number" }>;

/** An entity with the numbers it takes. */
export type LimitedEntity = { name: string; min: number; max: number };

export type TargetLimits = {
  /** What every target takes: the tightest bounds; step and unit only when all have the same. */
  common: Pick<NumberEditor, "min" | "max" | "step" | "unit">;
  /** Each target with its own bounds, for the sentence under the field. */
  targets: LimitedEntity[];
};

const NO_LIMITS: TargetLimits = { common: {}, targets: [] };

/** The value all of them have; undefined when they differ. */
function sharedBy<T>(values: readonly T[]): T | undefined {
  return values.every((value) => value === values[0]) ? values[0] : undefined;
}

/**
 * What the targets of an action take as a number (0.18, Fund 88). None as soon as one of them is
 * unknown here (a formula, an ingredient that is empty or has only its default, an entity HA does
 * not have) or names no bounds.
 */
export function limitsOfTargets({
  of,
  entities,
}: {
  of: StateSource;
  entities: readonly EntityOption[];
}): TargetLimits {
  const found = of.entityIds.map((id) => entities.find((entity) => entity.entityId === id));
  const targets = found.flatMap((entity): LimitedEntity[] => {
    const { min, max } = entity?.limits ?? {};
    return entity && min !== undefined && max !== undefined
      ? [{ name: entity.name, min, max }]
      : [];
  });
  const isKnown = targets.length > 0 && targets.length === of.entityIds.length;
  if (!isKnown || of.isOpen || of.isDefault || (of.places ?? []).length > 0) return NO_LIMITS;

  const step = sharedBy(found.map((entity) => entity?.limits?.step));
  const unit = sharedBy(found.map((entity) => entity?.unit)) ?? undefined;

  return {
    common: {
      min: Math.max(...targets.map((target) => target.min)),
      max: Math.min(...targets.map((target) => target.max)),
      ...(step !== undefined ? { step } : {}),
      ...(unit ? { unit } : {}),
    },
    targets,
  };
}

/** The first target that does not take this number; undefined when all do. */
export function refusedBy(
  value: number | undefined,
  targets: readonly LimitedEntity[],
): LimitedEntity | undefined {
  if (value === undefined) return undefined;

  return targets.find((target) => value < target.min || value > target.max);
}
