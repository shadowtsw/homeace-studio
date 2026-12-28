import type { EntryAction } from "@/constants/entries";
import type { Entry, EntryChanges, EntryDetails } from "@/types/entry";
import type { ThingRef } from "@/utils/entries/listChanges";

import { apiFetch, apiFetchList, apiPost, apiSend, type HaList } from "./api";
import { sameEntryHeader } from "./registryIds";

/** URL path segment per action (POST /api/entries/:id/<segment>). */
const ACTION_PATH: Record<EntryAction, string> = {
  run: "run",
  turnOn: "turn-on",
  turnOff: "turn-off",
};

const entryPath = (entityId: string): string => `/entries/${encodeURIComponent(entityId)}`;

/** All automations, scripts, scenes and helpers, sorted by name. */
export function fetchEntries(): Promise<HaList<Entry>> {
  return apiFetchList<Entry>({ path: "/entries" });
}

export type MoveEntryOptions = ThingRef & {
  /** Target folder like "Haus/Pool"; null takes the entry out of every category. */
  categoryPath: string | null;
};

/**
 * Moves an entry into a folder. HA categories are created and cleaned up by the backend.
 */
export async function moveEntry({ categoryPath, ...ref }: MoveEntryOptions): Promise<void> {
  await apiPost<null>({
    path: `${entryPath(ref.entityId)}/move`,
    body: { categoryPath },
    headers: sameEntryHeader(ref),
  });
}

export type DuplicateEntryOptions = ThingRef & { name: string };

/** The copy; for a group, how many members HA no longer has and the copy left out. */
export type DuplicatedEntry = { entityId: string; leftOutMembers?: number };

/** Copies an automation, script or helper with folder, labels and area. */
export function duplicateEntry({ name, ...ref }: DuplicateEntryOptions): Promise<DuplicatedEntry> {
  return apiPost<DuplicatedEntry>({
    path: `${entryPath(ref.entityId)}/duplicate`,
    body: { name },
    headers: sameEntryHeader(ref),
  });
}

/** Aliases: HA sends them only for one entry at a time. */
export function fetchEntryDetails(entityId: string): Promise<EntryDetails> {
  return apiFetch<EntryDetails>({ path: `${entryPath(entityId)}/details` });
}

export type UpdateEntryOptions = ThingRef & { changes: EntryChanges };

/**
 * Changes name, icon, area, labels, aliases, hidden or disabled in HA. @returns The entry as HA now
 * has it.
 */
export function updateEntry({ changes, ...ref }: UpdateEntryOptions): Promise<Entry> {
  return apiSend<Entry>({
    method: "PATCH",
    path: entryPath(ref.entityId),
    body: changes,
    headers: sameEntryHeader(ref),
  });
}

export type RunEntryActionOptions = ThingRef & { action: EntryAction };

/** Runs, switches on or switches off an entry in HA. */
export async function runEntryAction({ action, ...ref }: RunEntryActionOptions): Promise<void> {
  await apiPost<null>({
    path: `${entryPath(ref.entityId)}/${ACTION_PATH[action]}`,
    headers: sameEntryHeader(ref),
  });
}

export type UpdateEntryExtrasOptions = ThingRef & {
  extras: { isFavorite?: boolean; note?: string | null };
};

/** Saves favorite and note (only in HomeAce Studio). */
export async function updateEntryExtras({
  extras,
  ...ref
}: UpdateEntryExtrasOptions): Promise<void> {
  await apiSend<null>({
    method: "PATCH",
    path: `${entryPath(ref.entityId)}/extras`,
    body: extras,
    headers: sameEntryHeader(ref),
  });
}

/**
 * The name in the entry's own file (backend `nameInFileState`, the one place that decides it):
 * `differs` offers "Angleichen"; `kept` with `reason` where HA does not let HomeAce write it.
 */
export type NameInFileState = {
  status: "same" | "differs" | "kept" | "none";
  alias: string | null;
  reason: "outside" | "number" | "yaml" | null;
};

export function fetchNameInFile(entityId: string): Promise<NameInFileState> {
  return apiFetch<NameInFileState>({ path: `${entryPath(entityId)}/name-in-file` });
}

/** A row as the page showed it: nothing is written when HA or the file says something else now. */
export type AlignItem = { entityId: string; name: string; alias: string };

/** `noVersion`: the state before could not be kept as a version, so nothing was written. */
export type AlignOutcome =
  "written" | "same" | "changed" | "kept" | "noVersion" | "failed" | "notTried";

export type AlignResult = { entityId: string; result: AlignOutcome };

/** A row as the server answers it; `later`: its request ran out of time, the row is sent again. */
export type AlignAnswer = { entityId: string; result: AlignOutcome | "later" };

/**
 * Writes each entry's name into its file, one after the other (backend `AlignNamesService`). On
 * a slow Home Assistant the server stops starting rows after about 20 s and answers the rest `later`.
 */
export function alignNames(items: AlignItem[]): Promise<AlignAnswer[]> {
  return apiPost<AlignAnswer[]>({ path: "/entries/align-names", body: { items } });
}
