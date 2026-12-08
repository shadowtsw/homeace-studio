import { DEMO_LIMITS } from "../demo.constants";
import { DemoLimitError } from "../demo-limit.error";
import type { FakeHaData } from "./data";

/** What a create in the invented home adds one of. */
export type DemoLimitKind = "entries" | "areas" | "labels" | "openGroupDialogs";

const COUNTS: Record<DemoLimitKind, (ha: FakeHaData) => number> = {
  entries: (ha) => ha.registry.size,
  areas: (ha) => ha.areas.length,
  labels: (ha) => ha.labels.length,
  openGroupDialogs: (ha) => ha.groupFlows.size,
};

/**
 * Throws {@link DemoLimitError} when the invented home has no room for one more. Call it before
 * anything changes, so a refused create leaves nothing behind.
 */
export function requireRoom({ ha, kind }: { ha: FakeHaData; kind: DemoLimitKind }): void {
  if (COUNTS[kind](ha) >= DEMO_LIMITS[kind]) throw new DemoLimitError(kind);
}

/**
 * Throws {@link DemoLimitError} when a saved automation, script or scene is larger than the demo
 * keeps (`DEMO_LIMITS.configJsonLength`). Call it before anything changes.
 */
export function requireSmallConfig(config: unknown): void {
  if (JSON.stringify(config).length > DEMO_LIMITS.configJsonLength) {
    throw new DemoLimitError("config size");
  }
}

/**
 * Throws {@link DemoLimitError} for a new blueprint file when its kind has no room or its text is
 * larger than the demo keeps. Overwriting an existing file only checks the size.
 */
export function requireBlueprintRoom({
  count,
  isNew,
  yaml,
}: {
  count: number;
  isNew: boolean;
  yaml: string;
}): void {
  if (yaml.length > DEMO_LIMITS.blueprintYamlLength) throw new DemoLimitError("blueprint size");
  if (isNew && count >= DEMO_LIMITS.blueprintsPerDomain) throw new DemoLimitError("blueprints");
}

/** The same for folders, which HA counts per kind (`scope`). */
export function requireFolderRoom({ count }: { count: number }): void {
  if (count >= DEMO_LIMITS.foldersPerKind) throw new DemoLimitError("folders");
}
