import type { ThingRef } from "@/utils/entries/listChanges";

import { ApiError, apiFetch, apiPost } from "./api";
import { sameEntryHeader } from "./registryIds";

/** A flow, scene, group or template helper that names an entity, and how often. */
export type EntityReference = {
  entityId: string;
  name: string;
  /** "automation", "script", "scene", "group" or "template" (a template helper of any kind). */
  kind: string;
  /** The places HomeAce Studio rewrites when `isEditable`, else all places. */
  count: number;
  /** In automations.yaml / scripts.yaml, so HomeAce Studio can rewrite it. */
  isEditable: boolean;
  /**
   * Places beyond `count` that the blueprint file of the flow names itself: HomeAce Studio does not
   * write there. With nothing else to write the flow is not editable (0.17.3, Session 154).
   */
  blueprint?: { path: string; name: string; count: number };
  /**
   * HomeAce Studio could not read this flow (disabled in HA, in no file HA hands out): whether it
   * names the ID is not known. Never written, never in the result of a rename.
   */
  isUnread?: true;
  /** With `isUnread`: HA did not hand its file out this time; without it, no file HA has it in. */
  isFailed?: true;
};

/** Why a place still names the old ID (backend `SKIP_REASON`). */
export type SkipReason = "manual" | "unticked" | "blueprint" | "failed" | "unreachable";

export type RenameResult = {
  entityId: string;
  /** Rewritten with the new ID, with the places really replaced. */
  updated: EntityReference[];
  /** Still on the old ID, each with why; a blueprint flow can be in both lists. */
  skipped: (EntityReference & { reason: SkipReason })[];
};

/**
 * The answers with which the backend refuses a new ID before it asks HA to rename (invalid, taken,
 * a group would contain itself; `rename.service.ts`), or because the old one is another entry's by
 * now. By name, not by status: a 409 or 400 also comes from elsewhere, and any other failure may
 * have come after HA had renamed.
 */
const REFUSED_BEFORE_RENAME: ReadonlySet<string> = new Set([
  "ENTRY_ID_INVALID",
  "ENTRY_ID_TAKEN",
  "ENTRY_ID_CIRCLE",
  "ENTRY_HANDED_ON_CHANGE",
]);

/** The rename was refused before anything changed in HA: the old ID is what it was. */
export const isRefusedBeforeRename = (error: unknown): boolean =>
  error instanceof ApiError && REFUSED_BEFORE_RENAME.has(error.messageId);

const entryPath = (entityId: string): string => `/entries/${encodeURIComponent(entityId)}`;

export function fetchReferences(entityId: string): Promise<EntityReference[]> {
  return apiFetch<EntityReference[]>({ path: `${entryPath(entityId)}/references` });
}

export type RenameEntityOptions = ThingRef & {
  newEntityId: string;
  withReferences: boolean;
};

/** Changes the entity ID in HA, and in the flows that name it when `withReferences`. */
export function renameEntity({
  newEntityId,
  withReferences,
  ...ref
}: RenameEntityOptions): Promise<RenameResult> {
  return apiPost<RenameResult>({
    path: `${entryPath(ref.entityId)}/rename`,
    body: { newEntityId, withReferences },
    headers: sameEntryHeader(ref),
  });
}
