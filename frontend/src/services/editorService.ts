import type { DeviceWords, EditorCatalog, EntityOption, Flow } from "@/types/editor";

import { apiFetch, apiPost, apiSend } from "./api";

/** All trigger, condition and action types with names in this language. */
export function fetchCatalog(language: string): Promise<EditorCatalog> {
  return apiFetch<EditorCatalog>({ path: `/editor/catalog?lang=${encodeURIComponent(language)}` });
}

export type FetchDeviceWordsOptions = {
  language: string;
  /** Integrations of the device blocks, e.g. ["light", "mobile_app"]. */
  domains: string[];
};

/** HA's words of device blocks for these integrations, in this language. */
export function fetchDeviceWords({
  language,
  domains,
}: FetchDeviceWordsOptions): Promise<DeviceWords> {
  const query = new URLSearchParams({ lang: language, domains: domains.join(",") });

  return apiFetch<DeviceWords>({ path: `/editor/device-words?${query.toString()}` });
}

/** The stored config of an automation or script, with names of its entities. */
export function fetchFlow(entityId: string): Promise<Flow> {
  return apiFetch<Flow>({ path: `/editor/flows/${encodeURIComponent(entityId)}` });
}

export type SaveFlowOptions = {
  entityId: string;
  config: Record<string, unknown>;
  /** The config the edits started from; HA's differing one refuses the save (409). */
  base: Record<string, unknown>;
};

/** Writes the whole config back to HA; returns the flow as saved. */
export function saveFlow({ entityId, config, base }: SaveFlowOptions): Promise<Flow> {
  return apiSend<Flow>({
    method: "PUT",
    path: `/editor/flows/${encodeURIComponent(entityId)}`,
    body: { config, base },
  });
}

/**
 * Every entity HA has, for the entity picker and the entities in the list; with `withDisabled` also
 * the disabled ones of the registry (no state, `isDisabled`).
 */
export function fetchEntities(withDisabled = false): Promise<EntityOption[]> {
  return apiFetch<EntityOption[]>({
    path: withDisabled ? "/entities?withDisabled=true" : "/entities",
  });
}

/** The names of the attributes these entities have right now, by entity. */
export function fetchAttributes(entityIds: string[]): Promise<Record<string, string[]>> {
  const ids = encodeURIComponent(entityIds.join(","));

  return apiFetch<Record<string, string[]>>({ path: `/entities/attributes?ids=${ids}` });
}

export type MoveEntityToFolderOptions = {
  entityId: string;
  categoryPath: string | null;
};

/** Puts a plain entity into a folder; null takes it out. */
export async function moveEntityToFolder({
  entityId,
  categoryPath,
}: MoveEntityToFolderOptions): Promise<void> {
  await apiPost<null>({
    path: `/entities/${encodeURIComponent(entityId)}/move`,
    body: { categoryPath },
  });
}
