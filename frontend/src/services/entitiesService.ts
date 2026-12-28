import type {
  BulkEntityChanges,
  BulkEntityResult,
  DeviceAreaResult,
  EntityChanges,
  EntityDisplayChanges,
  EntityExtras,
  EntityProperties,
  EntityUpdateResult,
} from "@/types/entity";
import type { ThingRef } from "@/utils/entries/listChanges";

import { apiFetch, apiPost, apiSend } from "./api";
import { idsOfMany, registryIdHeader } from "./registryIds";

/** Plain entities: properties, display, favorite and note, the device's area, several at once. */

const entityPath = (entityId: string): string => `/entities/${encodeURIComponent(entityId)}`;

export function fetchEntityProperties(entityId: string): Promise<EntityProperties> {
  return apiFetch<EntityProperties>({ path: `${entityPath(entityId)}/properties` });
}

export type UpdateEntityOptions = {
  entityId: string;
  /** HA's own ID of the one that was edited; another one under the entity ID refuses it (409). */
  registryId?: string;
  changes: EntityChanges;
};

/** Name, icon, area, labels, aliases, hidden, disabled, "Anzeigen als". */
export function updateEntity({
  entityId,
  registryId,
  changes,
}: UpdateEntityOptions): Promise<EntityUpdateResult> {
  return apiSend<EntityUpdateResult>({
    method: "PATCH",
    path: entityPath(entityId),
    body: changes,
    headers: registryIdHeader(registryId),
  });
}

export type UpdateEntityDisplayOptions = {
  entityId: string;
  registryId?: string;
  changes: EntityDisplayChanges;
};

/** Unit and decimal places. */
export function updateEntityDisplay({
  entityId,
  registryId,
  changes,
}: UpdateEntityDisplayOptions): Promise<EntityProperties> {
  return apiSend<EntityProperties>({
    method: "PATCH",
    path: `${entityPath(entityId)}/display`,
    body: changes,
    headers: registryIdHeader(registryId),
  });
}

export type UpdateEntityExtrasOptions = ThingRef & {
  extras: { isFavorite?: boolean; note?: string | null };
};

/** Favorite and note, kept in HomeAce Studio (also for entities without a registry entry). */
export async function updateEntityExtras({
  entityId,
  registryId,
  extras,
}: UpdateEntityExtrasOptions): Promise<void> {
  await apiSend<null>({
    method: "PATCH",
    path: `${entityPath(entityId)}/extras`,
    body: extras,
    headers: registryIdHeader(registryId),
  });
}

export function fetchEntityExtras(): Promise<EntityExtras> {
  return apiFetch<EntityExtras>({ path: "/entities/extras" });
}

export type SetDeviceAreaOptions = ThingRef & { areaId: string | null };

/** The area of the entity's device: every entity of it without an area of its own follows. */
export function setDeviceArea({
  entityId,
  registryId,
  areaId,
}: SetDeviceAreaOptions): Promise<DeviceAreaResult> {
  return apiPost<DeviceAreaResult>({
    path: `${entityPath(entityId)}/device-area`,
    body: { areaId },
    headers: registryIdHeader(registryId),
  });
}

export type UpdateEntitiesOptions = { entities: readonly ThingRef[]; changes: BulkEntityChanges };

/** The same change for several entities, one after the other; one result each. */
export function updateEntities({
  entities,
  changes,
}: UpdateEntitiesOptions): Promise<BulkEntityResult[]> {
  return apiPost<BulkEntityResult[]>({
    path: "/entities/bulk",
    body: { ...idsOfMany(entities), changes },
  });
}
