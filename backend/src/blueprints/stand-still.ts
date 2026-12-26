import type { BlueprintDomain } from "../core/blueprints/import/blueprintFormat";
import type { Raw } from "../core/blueprints/import/tree";
import type { UnfinishedStep } from "../core/blueprints/recipe/unfinished";
import type { HaBlueprintEntry } from "./repositories/blueprint.repository";

/**
 * Why an automation or script made from a blueprint stands still (0.17 scene A1, check-up card
 * "Steht still"). HA cannot set such a flow up; it shows it as "unavailable" and keeps its stored
 * config, which still names the blueprint.
 */
export const STAND_STILL_REASON = {
  /** The blueprint file is not there (any more). */
  missing: "missing",
  /** HA cannot load the blueprint file. */
  broken: "broken",
  /** A step of the blueprint itself is not filled in: HA loads nothing from it (0.17.2, Fund 74). */
  unfinished: "unfinished",
  /** The blueprint is fine; it asks for something the flow lacks (e.g. a new required value). */
  needsInput: "needsInput",
  /** HA refuses what the blueprint makes with this flow's values and own steps. */
  refused: "refused",
  /**
   * HA shows it as on, but it never starts: a trigger of the blueprint reads a value this flow gives
   * a helper or a formula (0.17.3, Fund 80; `detail`: the ingredient's name).
   */
  fixedOnly: "fixedOnly",
  /** Not to be found out: HA's log says it. */
  unknown: "unknown",
} as const;
export type StandStillReason = (typeof STAND_STILL_REASON)[keyof typeof STAND_STILL_REASON];

export type StandStill = {
  entityId: string;
  domain: BlueprintDomain;
  /** Below `blueprints/<domain>/`, as the flow names it. */
  path: string;
  /** The blueprint's name; for a missing or broken file the file name. */
  blueprintName: string;
  reason: StandStillReason;
  /** `unfinished`: the step that is not filled in. */
  step?: Pick<UnfinishedStep, "section" | "kind">;
  /** `refused`: HA's own words; `fixedOnly`: the ingredient. */
  detail?: string;
};

/**
 * An automation or script on a blueprint that is disabled in HA (0.17.3, Fund 85 b): HA never sets it
 * up, so it does not count it as a user of the file. Not standing still: the check-up leaves it out.
 */
export type DisabledFlow = Pick<StandStill, "entityId" | "domain" | "path"> & {
  reason: "disabled";
};

/** Flows on a blueprint HA leaves out when it names its users: standing still, or disabled. */
export type UncountedFlow = StandStill | DisabledFlow;

/** What the check-up says of the blueprint behind it. */
export type StillBlueprint = Pick<StandStill, "path" | "reason" | "step" | "detail"> & {
  name: string;
};

export function blueprintOfStill(still: StandStill): StillBlueprint {
  const { blueprintName: name, path, reason, step, detail } = still;
  return { name, path, reason, ...(step ? { step } : {}), ...(detail ? { detail } : {}) };
}

/** An unavailable flow and the blueprint its stored config names. */
export type UnavailableBlueprintFlow = {
  entityId: string;
  domain: BlueprintDomain;
  path: string;
  /** Its stored config. */
  stored: Raw;
};

/**
 * Sorts unavailable blueprint flows by whether their file is there and HA can read it, against HA's
 * `blueprint/list` of each domain. One whose file is fine is `unknown` here; `whyStill` finds out.
 *
 * @example
 * standStillOf({
 *   flows: [{ entityId: "automation.washer", domain: "automation", path: "x/washer.yaml" }],
 *   lists: { automation: {}, script: {} },
 * });
 * // [{ entityId: "automation.washer", domain: "automation", path: "x/washer.yaml",
 * //    blueprintName: "washer", reason: "missing" }]
 */
export function standStillOf({
  flows,
  lists,
}: {
  flows: readonly Omit<UnavailableBlueprintFlow, "stored">[];
  lists: Readonly<Record<BlueprintDomain, Readonly<Record<string, HaBlueprintEntry>>>>;
}): StandStill[] {
  return flows.map(({ entityId, domain, path }) => {
    const entries = lists[domain];
    const entry = Object.hasOwn(entries, path) ? entries[path] : undefined;
    let reason: StandStillReason = STAND_STILL_REASON.unknown;
    if (!entry) reason = STAND_STILL_REASON.missing;
    else if (entry.error) reason = STAND_STILL_REASON.broken;
    const name = entry?.metadata?.name;
    const hasName = typeof name === "string" && name.trim() !== "";
    const blueprintName = hasName ? name : nameOfPath(path);
    return { entityId, domain, path, blueprintName, reason };
  });
}

/** The blueprint path a stored flow config names; null when it is no blueprint flow. */
export function blueprintPathOf(stored: unknown): string | null {
  if (typeof stored !== "object" || stored === null || !Object.hasOwn(stored, "use_blueprint")) {
    return null;
  }
  const use = (stored as { use_blueprint: unknown }).use_blueprint;
  if (typeof use !== "object" || use === null || !Object.hasOwn(use, "path")) return null;
  const path = (use as { path: unknown }).path;
  return typeof path === "string" && path !== "" ? path : null;
}

/** "community/washer_done.yaml" → "washer_done": the only name a missing file still has. */
export function nameOfPath(path: string): string {
  const file = path.split("/").pop() ?? path;
  return file.replace(/\.ya?ml$/i, "") || path;
}
