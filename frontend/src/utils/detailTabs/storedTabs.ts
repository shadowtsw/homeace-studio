import { MAX_OPEN_TABS } from "@/constants/detailTabs";
import { ENTITY_ID, isPossibleEntityId } from "@/core/entityId";
import { isRecord } from "@/utils/record";

import { freshContent, type TabList } from "./tabList";

/** The only form that is read; a change of the form gets a new number. */
const VERSION = 1;

/** Far more than five of HA's longest IDs take. A longer text is not even parsed. */
const MAX_STORED_LENGTH = 10_000;

/** HA's own ID of an entity: 32 hex digits today. */
const REGISTRY_ID = /^[0-9a-z]{1,64}$/i;

/** The open tabs as they were kept: an entity ID each, null for an empty one. Never without a tab. */
export type StoredTabs = {
  ids: readonly (string | null)[];
  /** HA's own ID of each in `ids`, which tells it apart when its entity ID was handed on. */
  registryIds: readonly (string | null)[];
  /** The place of the active one in `ids`. */
  active: number;
};

/**
 * What the browser kept of the open tabs. Its storage may hold anything (an own hand, another
 * version, another page), so this builds a fresh object of what it knows and passes nothing on.
 * Whether an ID exists says HA later (`useKeptTabs`).
 *
 * @returns Null when it cannot be read: then the app starts without tabs.
 */
export function readStoredTabs(raw: unknown): StoredTabs | null {
  if (typeof raw !== "string" || raw.length > MAX_STORED_LENGTH) return null;

  const value = parsed(raw);
  if (!isRecord(value) || value.v !== VERSION || !Array.isArray(value.ids)) return null;

  const ids: (string | null)[] = [];
  const registryIds: (string | null)[] = [];
  const keptRegistryIds: unknown[] = Array.isArray(value.registryIds) ? value.registryIds : [];
  let active = 0;
  const places: unknown[] = value.ids.slice(0, MAX_OPEN_TABS);
  for (const [place, id] of places.entries()) {
    if (!isTabContent(id) || (id !== null && ids.includes(id))) continue;
    if (place === value.active) active = ids.length;
    ids.push(id);
    registryIds.push(id === null ? null : registryIdFrom(keptRegistryIds[place]));
  }

  return ids.length > 0
    ? { ids, registryIds, active }
    : { ids: [null], registryIds: [null], active: 0 };
}

/**
 * What is kept: IDs and the active place, no names, nothing typed, no way back.
 *
 * @param registryIdOf HA's own ID of what a tab shows, as far as the lists know one.
 */
export function toStoredTabs(
  { tabs, activeKey }: TabList,
  registryIdOf: (entityId: string) => string | undefined,
): string {
  return JSON.stringify({
    v: VERSION,
    ids: tabs.map(({ entityId }) => entityId),
    registryIds: tabs.map(({ entityId }) => (entityId && registryIdOf(entityId)) ?? null),
    active: Math.max(
      0,
      tabs.findIndex(({ key }) => key === activeKey),
    ),
  });
}

/** The kept tabs as a list, each as if just opened. */
export function tabListOf({ ids, active }: Pick<StoredTabs, "ids" | "active">): TabList {
  return {
    tabs: ids.map((entityId, index) => ({ ...freshContent(entityId), key: index + 1 })),
    activeKey: active + 1,
    nextKey: ids.length + 1,
  };
}

function parsed(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** A broken one counts as none: the entity ID alone tells then, as for YAML without an id. */
const registryIdFrom = (value: unknown): string | null =>
  typeof value === "string" && REGISTRY_ID.test(value) ? value : null;

/** Null, or an ID a tab can hold (`isTabPlace` knows only those); no page like a new group. */
function isTabContent(value: unknown): value is string | null {
  return value === null || (isPossibleEntityId(value) && ENTITY_ID.test(value));
}
