import { MAX_OPEN_TABS } from "@/constants/detailTabs";
import type { DetailTab } from "@/constants/entries";
import { ENTITY_ID } from "@/core/entityId";
import type { EntityIdMove } from "@/utils/drafts";

import { isEntryStep, pushStep, type AnyStep, type TrailStep } from "./trail";

/** How a tab was left, to show its entry that way again; all null for one just opened. */
export type TabMemory = {
  /** The tab inside the detail ("Ablauf", "Eigenschaften" …). */
  view: DetailTab | null;
  /** How far the detail was scrolled down, in px. */
  scrollTop: number | null;
  /** The run shown on the flow; null: the plain flow. */
  runId: string | null;
};

/** What one of the open tabs of the detail column shows. */
export type TabContent = TabMemory & {
  /** The open entry or plain entity; null in an empty tab. */
  entityId: string | null;
  /** The way back from it ("← …"), the last step at the end. */
  trail: readonly AnyStep[];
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
  return { entityId, trail: [], view: null, scrollTop: null, runId: null };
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

/** Notes something about an entry in the tab that has it; without one nothing changes. */
export function rememberIn(
  list: TabList,
  { entityId, ...memory }: { entityId: string } & Partial<TabMemory>,
): TabList {
  const tab = tabWith(list, entityId);
  return tab ? setContent(list, { key: tab.key, content: { ...tab, ...memory } }) : list;
}

/** Another way back for the active tab. */
export function withTrail(list: TabList, trail: readonly AnyStep[]): TabList {
  const active = activeTabOf(list);
  return setContent(list, { key: active.key, content: { ...active, trail } });
}

/** Opens an entry, with one more step on the way back from it. */
export function openFrom(
  list: TabList,
  { entityId, step }: { entityId: string; step: AnyStep },
): TabList {
  const next = openEntry(list, entityId);
  return withTrail(next, pushStep(activeTabOf(next).trail, step));
}

/**
 * A link from one detail to another. In the same tab the way so far goes on; an entry open in another
 * tab is shown there, with the step on top of that tab's own way.
 */
export function jumpTo(list: TabList, { from, to }: { from: TrailStep; to: string }): TabList {
  const active = activeTabOf(list);
  const isElsewhere = tabWith(list, to) !== null;
  // A new group is in no tab: what the tab showed before it has no part in this way
  const isGoingOn = !isElsewhere && active.entityId === from.entityId;
  if (!isGoingOn) return openFrom(list, { entityId: to, step: from });

  return withTrail(openEntry(list, to), pushStep(active.trail, from));
}

/**
 * "← …": back to the place of a step, with the rest of the way kept. An entry still open in another
 * tab is shown there as it was left, else the active tab shows it on the tab the step names.
 */
export function stepBack(
  list: TabList,
  { step, left }: { step: TrailStep; left: readonly AnyStep[] },
): TabList {
  const popped = withTrail(list, left);
  // A new group is a page without a tab
  if (!ENTITY_ID.test(step.entityId)) return popped;
  if (tabWith(popped, step.entityId)) return openEntry(popped, step.entityId);

  const content = { ...freshContent(step.entityId), trail: left, view: step.tab };
  return setContent(popped, { key: popped.activeKey, content });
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

/**
 * Entries dropped beside the tabs. One gets a new tab; for several, empty tabs do not count as
 * taken and are used by the first of them. All or none, like `openInNewTabs`.
 */
export function openDropped(list: TabList, entityIds: readonly string[]): TabList {
  const last = entityIds[entityIds.length - 1];
  if (entityIds.length < 2 || last === undefined) return openInNewTabs(list, entityIds);

  const added = [...new Set(entityIds)].filter((entityId) => !tabWith(list, entityId));
  const empty = list.tabs.filter((tab) => tab.entityId === null);
  if (list.tabs.length - empty.length + added.length > MAX_OPEN_TABS) return list;

  let next = list;
  for (const { key } of empty) {
    const entityId = added.shift();
    if (entityId !== undefined) next = setContent(next, { key, content: freshContent(entityId) });
  }
  next = openInNewTabs(next, added);
  return activateTab(next, tabWith(next, last)?.key ?? next.activeKey);
}

/** Closes a tab. The last one becomes empty instead: the column is never without a tab. */
export function closeTab(list: TabList, key: number): TabList {
  return withoutTabs(list, (tab) => tab.key === key);
}

/**
 * Entries that are gone: every tab with one of them closes, and no way leads back to them. Their IDs
 * may belong to other entries by now.
 */
export function dropEntries(list: TabList, entityIds: ReadonlySet<string>): TabList {
  const isGone = (step: AnyStep): boolean => isEntryStep(step) && entityIds.has(step.entityId);
  const left = withoutTabs(list, ({ entityId }) => entityId !== null && entityIds.has(entityId));
  if (!left.tabs.some(({ trail }) => trail.some(isGone))) return left;

  const tabs = left.tabs.map((tab) => ({
    ...tab,
    trail: tab.trail.filter((step) => !isGone(step)),
  }));
  return { ...left, tabs };
}

/**
 * Entries have new entity IDs: their tabs go on with them, as they are, and so do the ways back to
 * them. All at once: one may get the ID another one had until now.
 */
export function moveEntries(list: TabList, moves: readonly EntityIdMove[]): TabList {
  const newIds = new Map(moves.map(({ from, to }) => [from, to]));
  const newIdOf = (entityId: string): string => newIds.get(entityId) ?? entityId;
  const isMoved = ({ entityId }: OpenTab): boolean => entityId !== null && newIds.has(entityId);

  // A tab that has the new ID already (opened before the news came) goes: one entry, one tab
  const arrived = new Map(
    list.tabs
      .filter(isMoved)
      .map(({ entityId, key }) => [entityId === null ? null : newIdOf(entityId), key]),
  );
  const isStale = (tab: OpenTab): boolean => !isMoved(tab) && arrived.has(tab.entityId);
  const active = activeTabOf(list);

  const tabs = list.tabs
    .filter((tab) => !isStale(tab))
    .map((tab) => ({
      ...tab,
      entityId: tab.entityId === null ? null : newIdOf(tab.entityId),
      trail: tab.trail.map((step) =>
        isEntryStep(step) ? { ...step, entityId: newIdOf(step.entityId) } : step,
      ),
    }));
  const activeKey = isStale(active) ? arrived.get(active.entityId) : undefined;
  return { ...list, tabs, activeKey: activeKey ?? list.activeKey };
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
