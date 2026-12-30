import type { DependencyRole } from "@/constants/dependencies";

import { apiFetch } from "./api";

/** An automation, script, scene, group or template helper that uses an entity. */
export type DependencyUser = { entityId: string; name: string; roles: DependencyRole[] };

export type DependencyUse = {
  entityId: string;
  /** null when the entity no longer exists. */
  name: string | null;
  roles: DependencyRole[];
  exists: boolean;
  alsoUsedBy: DependencyUser[];
};

export type Dependencies = {
  entityId: string;
  uses: DependencyUse[];
  usedBy: DependencyUser[];
  /**
   * Automations and scripts HomeAce Studio could not read (disabled in HA, in no file HA hands
   * out), and template helpers it did not hand out this time (0.18): whether they use the entity is
   * not known, the tab says so (0.17.3, Fund 116).
   */
  unread?: UnreadFlow[];
};

/** A flow disabled in HA, or a template helper, that HomeAce Studio could not read. */
export type UnreadFlow = {
  entityId: string;
  name: string;
  /** HA did not hand it out this time; without it, no file HA hands out has the flow. */
  isFailed?: true;
};

export function fetchDependencies(entityId: string): Promise<Dependencies> {
  return apiFetch<Dependencies>({ path: `/dependencies/${encodeURIComponent(entityId)}` });
}
