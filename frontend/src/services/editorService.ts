import type { DeviceWords, EditorCatalog, EntityOption, Flow } from "@/types/editor";
import type { EntityAttributes } from "@/types/entityAttributes";
import type { ThingRef } from "@/utils/entries/listChanges";

import { apiFetch, apiFetchList, apiPost, apiSend, type HaList } from "./api";
import { idsOfMany, registryIdHeader, sameEntryHeader } from "./registryIds";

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
    headers: sameEntryHeader({ entityId }),
  });
}

/**
 * Every entity HA has, for the entity picker and the entities in the list; with `withDisabled` also
 * the disabled ones of the registry (no state, `isDisabled`).
 */
export function fetchEntities(withDisabled = false): Promise<HaList<EntityOption>> {
  return apiFetchList<EntityOption>({
    path: withDisabled ? "/entities?withDisabled=true" : "/entities",
  });
}

/** The names of the attributes these entities have right now, by entity. */
export function fetchAttributes(entityIds: string[]): Promise<Record<string, string[]>> {
  const ids = encodeURIComponent(entityIds.join(","));

  return apiFetch<Record<string, string[]>>({ path: `/entities/attributes?ids=${ids}` });
}

/** What a formula can read of one entity besides its state, with the values right now (0.18). */
export function fetchEntityAttributes(entityId: string): Promise<EntityAttributes> {
  return apiFetch<EntityAttributes>({
    path: `/entities/${encodeURIComponent(entityId)}/attributes`,
  });
}

/**
 * What an event entity sent in the last days, by kind of event (0.17.0, Fund 18): read from HA's
 * history by the backend, with its limits. Unchecked: read it with `readEventValueHistory`.
 */
export function fetchEventValues(entityId: string): Promise<unknown> {
  return apiFetch<unknown>({ path: `/entities/${encodeURIComponent(entityId)}/event-values` });
}

export type MoveEntityToFolderOptions = ThingRef & { categoryPath: string | null };

/** Puts a plain entity into a folder; null takes it out. */
export async function moveEntityToFolder({
  entityId,
  registryId,
  categoryPath,
}: MoveEntityToFolderOptions): Promise<void> {
  await apiPost<null>({
    path: `/entities/${encodeURIComponent(entityId)}/move`,
    body: { categoryPath },
    headers: registryIdHeader(registryId),
  });
}

/** What HA did with one entity of a batch (`POST /api/entities/move`). */
export const ENTITY_MOVE_STATUS = {
  moved: "moved",
  /** It was in that folder already. */
  unchanged: "unchanged",
  /** HA has no registry entry for it (any more). */
  notInRegistry: "notInRegistry",
  /** Another entity has its entity ID by now; it stays where it is. */
  handedOn: "handedOn",
  failed: "failed",
} as const;
export type EntityMoveStatus = (typeof ENTITY_MOVE_STATUS)[keyof typeof ENTITY_MOVE_STATUS];

/** At most this many in one request; the backend refuses more. */
export const ENTITY_MOVE_MAX = 100;

/**
 * Several plain entities into one folder (null: out of their folders) in one request: the backend
 * reads HA's registry once instead of once per entity. One that fails does not stop the others.
 *
 * @returns What happened to each, in the order given.
 */
export function moveEntitiesToFolder({
  entities,
  categoryPath,
}: {
  entities: readonly ThingRef[];
  categoryPath: string | null;
}): Promise<{ entityId: string; status: EntityMoveStatus }[]> {
  return apiPost<{ entityId: string; status: EntityMoveStatus }[]>({
    path: "/entities/move",
    body: { ...idsOfMany(entities), categoryPath },
  });
}
