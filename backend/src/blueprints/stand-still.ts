import type { BlueprintDomain } from "../core/blueprints/import/blueprintFormat";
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
  /** The blueprint is fine; it asks for something the flow lacks (e.g. a new required value). */
  needsInput: "needsInput",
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
};

/** An unavailable flow and the blueprint its stored config names. */
export type UnavailableBlueprintFlow = { entityId: string; domain: BlueprintDomain; path: string };

/**
 * Sorts unavailable blueprint flows by why they stand still, against HA's `blueprint/list` of each
 * domain.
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
  flows: readonly UnavailableBlueprintFlow[];
  lists: Readonly<Record<BlueprintDomain, Readonly<Record<string, HaBlueprintEntry>>>>;
}): StandStill[] {
  return flows.map((flow) => {
    const entries = lists[flow.domain];
    const entry = Object.hasOwn(entries, flow.path) ? entries[flow.path] : undefined;
    let reason: StandStillReason = STAND_STILL_REASON.needsInput;
    if (!entry) reason = STAND_STILL_REASON.missing;
    else if (entry.error) reason = STAND_STILL_REASON.broken;
    const name = entry?.metadata?.name;
    const hasName = typeof name === "string" && name.trim() !== "";
    const blueprintName = hasName ? name : nameOfPath(flow.path);
    return { ...flow, blueprintName, reason };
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
