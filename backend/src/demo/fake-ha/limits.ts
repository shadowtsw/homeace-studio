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

/** The same for folders, which HA counts per kind (`scope`). */
export function requireFolderRoom({ count }: { count: number }): void {
  if (count >= DEMO_LIMITS.foldersPerKind) throw new DemoLimitError("folders");
}
