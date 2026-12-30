import { useMediaQuery } from "@vueuse/core";
import { defineStore } from "pinia";
import { computed, shallowRef, watch } from "vue";

import { useKeptTabs } from "@/composables/detailTabs/useKeptTabs";
import { useTabMemory } from "@/composables/detailTabs/useTabMemory";
import { useTabPlace } from "@/composables/detailTabs/useTabPlace";
import { NO_OPEN_TABS_MEDIA_QUERY } from "@/constants/detailTabs";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";
import {
  activateTab,
  activeTabOf,
  addTab,
  clearTab,
  closeTab,
  dropEntries,
  emptyTabList,
  freshContent,
  moveEntries,
  openEntry,
  openFrom,
  openDropped,
  openInNewTabs,
  showInTab,
  tabWith,
  withTrail,
  type TabList,
} from "@/utils/detailTabs/tabList";
import { isEntryStep } from "@/utils/detailTabs/trail";
import type { EntityIdMove } from "@/utils/drafts";

/**
 * The open tabs of the detail column: several entries at once, one of them shown. These are neither
 * the tabs of the browser (authTabs) nor the tabs inside a detail (useDetailTabs: "Ablauf",
 * "Eigenschaften" …).
 *
 * One rule holds after every step: where the detail shows a tab (`isTabPlace`),
 * `studio.selectedEntityId` is the entry of the active tab. The app keeps opening entries through
 * `studio.selectEntry`; this store follows, and writes the selection only when the user acts on the
 * tabs themselves or goes a way back.
 *
 * While the tabs rest, a list of one takes their place (`resting`): what is open now, with the way
 * back from it. Anything opened the normal way starts it anew.
 *
 * The open tabs outlive a reload (`useKeptTabs`).
 */
export const useDetailTabsStore = defineStore("detailTabs", () => {
  const studio = useStudioStore();
  const settings = useSettingsStore();
  const { isEmptyInFront, isTabPlace, openPage, pageBehind, pickPage } = useTabPlace();
  const isPhone = useMediaQuery(NO_OPEN_TABS_MEDIA_QUERY);

  /**
   * Whether the tabs count: not when switched off in the settings, nor on phones. While they rest, this
   * store neither follows nor writes the selection, and the detail shows the one open entry.
   */
  const isLive = computed(() => settings.isTabsEnabled && !isPhone.value);

  const kept = useKeptTabs();
  const list = shallowRef<TabList>(kept.start);
  const tabs = computed(() => list.value.tabs);
  const active = computed(() => activeTabOf(list.value));

  const resting = shallowRef<TabList>(restingOn(studio.selectedEntityId));
  /** The open entry with what is remembered about it, whether the tabs count or rest. */
  const current = computed(() => activeTabOf(isLive.value ? list.value : resting.value));

  /** Something was opened the normal way: a click, a search, or the app itself. */
  function follow(entityId: string): void {
    const step = openPage();
    list.value = step ? openFrom(list.value, { entityId, step }) : openEntry(list.value, entityId);
  }

  let isOwnWrite = false;

  /** This store opens an entry; following it would forget the way back. */
  function select(entityId: string | null): void {
    isOwnWrite = true;
    try {
      studio.selectEntry(entityId);
    } finally {
      isOwnWrite = false;
    }
  }

  /** The entry of the active tab becomes the open one. */
  function showActive(): void {
    select(active.value.entityId);
  }

  /** The user acts on the tabs: the list changes and the detail shows its active tab. */
  function apply(next: TabList): void {
    list.value = next;
    if (!isLive.value) return;
    // An empty tab shows too while a card or a blueprint is chosen on the left (as in the dummy)
    isEmptyInFront.value = active.value.entityId === null;
    showActive();
  }
  // A card or a blueprint chosen on the left, also the same one again, closes what is open
  studio.$onAction(({ name }) => {
    if (name === "selectEntry" && !isOwnWrite) isEmptyInFront.value = false;
  });

  /** The tabs count again: they take over what is open now, like a click on it. */
  function wake(): void {
    if (!isTabPlace.value) return;
    if (studio.selectedEntityId === null) {
      showActive();
      return;
    }

    follow(studio.selectedEntityId);
    const page = openPage();
    const { trail } = activeTabOf(resting.value);
    list.value = withTrail(list.value, page ? [page, ...trail] : trail);
  }

  /** The tabs rest: what is open stays open, with the ways back to entries. */
  function rest(): void {
    const { entityId, trail } = active.value;
    const isShown = entityId === studio.selectedEntityId;
    const next = restingOn(studio.selectedEntityId);
    resting.value = isShown ? withTrail(next, trail.filter(isEntryStep)) : next;
    isEmptyInFront.value = false;
  }

  watch(
    () => studio.selectedEntityId,
    (entityId, previous) => {
      if (isOwnWrite) return;
      if (!isLive.value) resting.value = restingOn(entityId);
      if (!isLive.value || !isTabPlace.value || isRenamed({ from: previous, to: entityId })) return;

      if (entityId !== null) follow(entityId);
      // What was open is closed. After a page without a tab the tab comes back instead (below)
      else if (previous === active.value.entityId)
        list.value = clearTab(list.value, active.value.key);
    },
    { flush: "sync" },
  );
  // A page without tabs told of its new entry before it ended (a filled blueprint): the tab takes it
  watch(
    isTabPlace,
    (isPlace) => {
      const entityId = studio.selectedEntityId;
      if (!isPlace || !isLive.value || isOwnWrite || entityId === null) return;
      if (entityId !== active.value.entityId) follow(entityId);
    },
    { flush: "sync" },
  );
  // Tabs switched on, or a phone turned into a wide window
  watch(isLive, (isOn) => (isOn ? wake() : rest()), { flush: "sync" });
  if (isLive.value) wake();
  // A page without tabs is left and nothing was opened: the tab behind it shows its entry again.
  // Not sync: leaving takes several steps (the page closes, the folder is chosen, an entry opens)
  watch(
    () =>
      isLive.value &&
      isTabPlace.value &&
      studio.selectedEntityId === null &&
      active.value.entityId !== null,
    (isWaiting) => {
      if (isWaiting) showActive();
    },
  );

  /** "+": an empty tab at the end. False with as many open as there may be. */
  function add(): boolean {
    const next = addTab(list.value);
    const isAdded = next !== list.value;
    if (isAdded) apply(next);
    return isAdded;
  }

  function activate(key: number): void {
    apply(activateTab(list.value, key));
  }

  /** "x": a neighbour becomes active; the last tab stays, empty. */
  function close(key: number): void {
    apply(closeTab(list.value, key));
  }

  /** An entry dropped on a tab: it takes the place of what was there. */
  function replace(target: { key: number; entityId: string }): void {
    apply(showInTab(list.value, target));
  }

  /** Entries dropped beside the tabs (`openDropped`). False without room for all of them. */
  function openMany(entityIds: readonly string[]): boolean {
    const next = openDropped(list.value, entityIds);
    const isOpen = entityIds.every((id) => next.tabs.some((tab) => tab.entityId === id));
    if (isOpen && entityIds.length > 0) apply(next);
    return isOpen;
  }

  // #region Entries renamed or gone
  /** New entity IDs by the old one, for what still comes in about the old one. */
  const movedIds = new Map<string, string>();

  /** Entries have new entity IDs: their tabs go on with them. Whoever renames selects the new ID. */
  function move(moves: readonly EntityIdMove[]): void {
    for (const { from, to } of moves) movedIds.set(from, to);
    list.value = moveEntries(list.value, moves);
  }

  /** Renamed in HA while this page was closed: the restored tabs go on with the new IDs. */
  function followNewIds(renamed: readonly EntityIdMove[]): void {
    const open = renamed.find(({ from }) => from === studio.selectedEntityId);
    move(renamed);
    if (open) select(open.to);
  }

  /** A tab whose ID went to another entry comes back under its own new one. False without room. */
  function bringBack({ entityId, isShown }: { entityId: string; isShown: boolean }): boolean {
    if (isShown) return openMany([entityId]);
    const next = openInNewTabs(list.value, [entityId]);
    list.value = activateTab(next, list.value.activeKey);
    return tabWith(next, entityId) !== null;
  }

  /** The new ID of the open entry was selected: nothing new was opened, the tab has it already. */
  function isRenamed({ from, to }: { from: string | null; to: string | null }): boolean {
    return from !== null && movedIds.get(from) === to && active.value.entityId === to;
  }

  /**
   * Entries deleted here or in HA: their tabs close, also those in the background. The neighbour of
   * the open one takes its place, or the card or the blueprint it was opened from. While the tabs
   * rest nothing takes its place: the detail is empty.
   */
  function dropGone(entityIds: readonly string[]): void {
    const openId = studio.selectedEntityId;
    const isOpenGone = openId !== null && entityIds.includes(openId);
    const isShown = isLive.value && isTabPlace.value && openId === active.value.entityId;
    const page = isShown && isOpenGone ? pageBehind(active.value.trail) : null;

    const next = dropEntries(list.value, new Set(entityIds));
    if (isShown && !page) return apply(next);

    list.value = next;
    if (page) pickPage(page);
    if (isOpenGone) select(null);
    if (isOpenGone && !isLive.value) resting.value = restingOn(null);
  }
  // #endregion Entries renamed or gone

  kept.keep({ list, isLive, dropGone, follow: followNewIds });
  const memory = useTabMemory({
    list,
    resting,
    isLive,
    current,
    movedIds,
    isEmptyInFront,
    select,
    pickPage,
  });

  return {
    isLive,
    isTabPlace,
    isEmptyInFront,
    tabs,
    active,
    current,
    add,
    activate,
    close,
    replace,
    openMany,
    move,
    bringBack,
    dropGone,
    isWaiting: kept.isWaiting,
    isWaitingFor: kept.isWaitingFor,
    ...memory,
  };
});

/** A list of one, on what is open, nothing known about it. */
function restingOn(entityId: string | null): TabList {
  const start = emptyTabList();
  return { ...start, tabs: [{ ...freshContent(entityId), key: start.activeKey }] };
}
