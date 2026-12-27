import { MAX_OPEN_TABS } from "@/constants/detailTabs";

/** What one of the open tabs of the detail column shows. */
export type TabContent = {
  /** The open entry or plain entity; null in an empty tab. */
  entityId: string | null;
};

/** One of the open tabs. Its key stays while its content changes. */
export type OpenTab = TabContent & { key: number };

/** The open tabs, one of them active. There is always at least one, perhaps an empty one. */
export type TabList = {
  tabs: readonly OpenTab[];
  activeKey: number;
  /** The key of the next new tab; no key is used twice. */
  nextKey: number;
};

/**
 * The rules of the open tabs, without a store: every function returns the next list and leaves the
 * one it got alone. A list that cannot change comes back as it is. No entry is ever in two tabs.
 */

/** Content nobody has looked at yet. */
export function freshContent(entityId: string | null): TabContent {
  return { entityId };
}

/** The start: one empty tab. */
export function emptyTabList(): TabList {
  return { tabs: [{ ...freshContent(null), key: 1 }], activeKey: 1, nextKey: 2 };
}

export function activeTabOf({ tabs, activeKey }: TabList): OpenTab {
  const active = tabs.find((tab) => tab.key === activeKey) ?? tabs[0];
  if (!active) throw new Error("The list of open tabs is empty");
  return active;
}

export function tabWith(list: TabList, entityId: string): OpenTab | null {
  return list.tabs.find((tab) => tab.entityId === entityId) ?? null;
}

/** Makes a tab the active one. */
export function activateTab(list: TabList, key: number): TabList {
  const isThere = list.tabs.some((tab) => tab.key === key);
  return isThere && key !== list.activeKey ? { ...list, activeKey: key } : list;
}

/**
 * Shows an entry in this tab, fresh. An entry already open in another tab becomes active there
 * instead, as that tab left it.
 */
export function showInTab(
  list: TabList,
  { key, entityId }: { key: number; entityId: string },
): TabList {
  const held = tabWith(list, entityId);
  if (held) return activateTab(list, held.key);
  if (!list.tabs.some((tab) => tab.key === key)) return list;

  return { ...setContent(list, { key, content: freshContent(entityId) }), activeKey: key };
}

/**
 * The one rule for every way of opening (a click, arrow keys, a link, what the app opens itself):
 * the tab that has the entry becomes active, else the active tab shows it.
 */
export function openEntry(list: TabList, entityId: string): TabList {
  return showInTab(list, { key: list.activeKey, entityId });
}

/** Empties a tab, which stays where it is. */
export function clearTab(list: TabList, key: number): TabList {
  return setContent(list, { key, content: freshContent(null) });
}

/** A new empty tab at the end, active. With MAX_OPEN_TABS open the list stays as it is. */
export function addTab(list: TabList): TabList {
  return appendTabs(list, [null]);
}

/**
 * Several entries, each in a new tab; the last one becomes active. One that is open already keeps
 * its tab. Without room for all of them the list stays as it is.
 */
export function openInNewTabs(list: TabList, entityIds: readonly string[]): TabList {
  const last = entityIds[entityIds.length - 1];
  if (last === undefined) return list;

  const isNew = (entityId: string) => !tabWith(list, entityId);
  const added = [...new Set(entityIds)].filter(isNew);
  if (list.tabs.length + added.length > MAX_OPEN_TABS) return list;

  const next = appendTabs(list, added);
  return activateTab(next, tabWith(next, last)?.key ?? next.activeKey);
}

/** Closes a tab. The last one becomes empty instead: the column is never without a tab. */
export function closeTab(list: TabList, key: number): TabList {
  return withoutTabs(list, (tab) => tab.key === key);
}

/** Entries that are gone: every tab with one of them closes. */
export function dropEntries(list: TabList, entityIds: ReadonlySet<string>): TabList {
  return withoutTabs(list, (tab) => tab.entityId !== null && entityIds.has(tab.entityId));
}

/** An entry has a new entity ID: its tab goes on with it, as it is. */
export function moveEntry(list: TabList, { from, to }: { from: string; to: string }): TabList {
  const tab = tabWith(list, from);
  if (!tab || from === to) return list;

  // A tab that has the new ID already (opened before the news came) goes: one entry, one tab
  const others = dropEntries(list, new Set([to]));
  const moved = setContent(others, { key: tab.key, content: { ...tab, entityId: to } });
  return tabWith(list, to)?.key === list.activeKey ? activateTab(moved, tab.key) : moved;
}

function setContent(
  list: TabList,
  { key, content }: { key: number; content: TabContent },
): TabList {
  return {
    ...list,
    tabs: list.tabs.map((tab) => (tab.key === key ? { ...content, key } : tab)),
  };
}

/** New tabs at the end, the last one active; unchanged without room for all of them. */
function appendTabs(list: TabList, entityIds: readonly (string | null)[]): TabList {
  if (entityIds.length === 0 || list.tabs.length + entityIds.length > MAX_OPEN_TABS) return list;

  const added = entityIds.map((entityId, index) => ({
    ...freshContent(entityId),
    key: list.nextKey + index,
  }));
  const nextKey = list.nextKey + added.length;
  return { tabs: [...list.tabs, ...added], activeKey: nextKey - 1, nextKey };
}

/**
 * The list without some tabs. When the active one goes, its right neighbour takes its place, at the
 * end the left one.
 */
function withoutTabs(list: TabList, isGone: (tab: OpenTab) => boolean): TabList {
  const left = list.tabs.filter((tab) => !isGone(tab));
  if (left.length === list.tabs.length) return list;
  if (left.length === 0) {
    const active = activeTabOf(list);
    return { ...list, tabs: [{ ...freshContent(null), key: active.key }], activeKey: active.key };
  }

  const isActiveThere = left.some((tab) => tab.key === list.activeKey);
  if (isActiveThere) return { ...list, tabs: left };

  const activeIndex = list.tabs.findIndex((tab) => tab.key === list.activeKey);
  const right = list.tabs.slice(activeIndex).find((tab) => !isGone(tab));
  const neighbour = right ?? left[left.length - 1];
  return { ...list, tabs: left, activeKey: neighbour?.key ?? list.activeKey };
}
