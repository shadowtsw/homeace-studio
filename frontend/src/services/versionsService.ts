import type { PlanWhy } from "@/types/ownPlan";
import type { ThingRef } from "@/utils/entries/listChanges";

import { apiFetch, apiPost, apiSend } from "./api";
import { sameEntryHeader } from "./registryIds";

/** Where a version came from (backend: versions.model.ts). `ai` is reserved, nothing writes it yet. */
export type VersionSource = "base" | "homeace" | "outside" | "offline" | "restore" | "ai";

export type Version = {
  id: string;
  /** ISO 8601; for an open version when its first change was saved. */
  at: string;
  source: VersionSource;
  /** The whole config as HA stores it. */
  config: Record<string, unknown>;
  user?: { id: string; name: string };
  /** A name the user gave it; named versions are kept beyond the limit. */
  name?: string;
  /** Epoch ms until which saves in HomeAce Studio still join it. */
  openUntil?: number;
  saves?: number;
  /** `offline`: when HomeAce Studio last saw the config before. */
  since?: string;
  /** `restore`: the version that was brought back. */
  restoredFrom?: { id: string; at: string; name?: string };
  /** `restore`: the whole entry came back from the trash. */
  fromTrash?: boolean;
};

export type VersionKind = "automation" | "script" | "scene";

export type VersionsView = {
  ref: { kind: VersionKind; key: string; entityId: string };
  /** Oldest first. */
  versions: Version[];
  openVersionId: string | null;
  /** A scene's: the text helpers with a hidden value that HA does not know any more. */
  goneHelpers?: string[];
};

export type RestoredVersions = VersionsView & {
  /** Entity IDs renamed since that version, replaced by their current ones. */
  renamed: { from: string; to: string }[];
};

const base = (entityId: string): string => `/versions/${encodeURIComponent(entityId)}`;

export function fetchVersions(entityId: string): Promise<VersionsView> {
  return apiFetch<VersionsView>({ path: base(entityId) });
}

export type NameVersionOptions = ThingRef & {
  versionId: string;
  name: string | null;
  /** Taking the name away deletes the version at once; the user confirmed that. */
  confirmDrop?: boolean;
};

/** Names, renames or (null) unnames a version. */
export function nameVersion({
  versionId,
  name,
  confirmDrop,
  ...ref
}: NameVersionOptions): Promise<VersionsView> {
  return apiSend<VersionsView>({
    method: "PUT",
    path: `${base(ref.entityId)}/${encodeURIComponent(versionId)}/name`,
    body: { name, confirmDrop },
    headers: sameEntryHeader(ref),
  });
}

/** Closes the open version, so the next save starts a new one. */
export function closeOpenVersion(ref: ThingRef): Promise<VersionsView> {
  return apiPost<VersionsView>({
    path: `${base(ref.entityId)}/close`,
    headers: sameEntryHeader(ref),
  });
}

export type RestoreVersionOptions = ThingRef & { versionId: string };

/** Writes an earlier version back to HA; the state before stays as a version. */
export function restoreVersion({
  versionId,
  ...ref
}: RestoreVersionOptions): Promise<RestoredVersions> {
  return apiPost<RestoredVersions>({
    path: `${base(ref.entityId)}/${encodeURIComponent(versionId)}/restore`,
    headers: sameEntryHeader(ref),
  });
}

/** An entry in the trash ("Kürzlich gelöscht"), kept for 30 days with its versions. */
export type TrashItem = {
  kind: VersionKind;
  key: string;
  entityId: string;
  name: string;
  deletedAt: string;
  where: "homeace" | "outside";
  daysLeft: number;
  versionCount: number;
};

export function fetchTrash(): Promise<TrashItem[]> {
  return apiFetch<TrashItem[]>({ path: "/versions/trash" });
}

export type RestoreFromTrashOptions = { kind: VersionKind; key: string };

/**
 * The entry back from the trash: the entity ID HA gave it; `still`: a trigger of its blueprint reads
 * a value it gives a helper, so it is on and never starts (0.17.3, Fund 80: brought back anyway).
 */
export type TrashRestored = { entityId: string; name: string; still: PlanWhy | null };

/** Creates the entry in HA again, under its old ID; the answer has the entity ID HA gave it. */
export function restoreFromTrash({ kind, key }: RestoreFromTrashOptions): Promise<TrashRestored> {
  return apiPost<TrashRestored>({
    path: `/versions/trash/${encodeURIComponent(kind)}/${encodeURIComponent(key)}/restore`,
  });
}
