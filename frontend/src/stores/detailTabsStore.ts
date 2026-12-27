import { useMediaQuery } from "@vueuse/core";
import { defineStore } from "pinia";
import { computed, ref, shallowRef, watch } from "vue";

import { useTabPlace } from "@/composables/detailTabs/useTabPlace";
import { NO_OPEN_TABS_MEDIA_QUERY } from "@/constants/detailTabs";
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
  jumpTo,
  moveEntry,
  openEntry,
  openFrom,
  openInNewTabs,
  rememberIn,
  showInTab,
  stepBack,
  tabWith,
  withTrail,
  type TabList,
  type TabMemory,
} from "@/utils/detailTabs/tabList";
import { isEntryStep, type AnyStep, type TrailStep } from "@/utils/detailTabs/trail";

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
 */
export const useDetailTabsStore = defineStore("detailTabs", () => {
  const studio = useStudioStore();
  const { isEmptyInFront, isTabPlace, openPage, pageBehind, pickPage } = useTabPlace();
  const isPhone = useMediaQuery(NO_OPEN_TABS_MEDIA_QUERY);

  /** Switched off, the detail shows the one open entry. */
  const isEnabled = ref(true);
  /** Whether the tabs count. While they rest, this store neither follows nor writes the selection. */
  const isLive = computed(() => isEnabled.value && !isPhone.value);

  const list = shallowRef<TabList>(emptyTabList());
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

  /** Entries dropped beside the tabs, each in a new one. False without room for all of them. */
  function openMany(entityIds: readonly string[]): boolean {
    const next = openInNewTabs(list.value, entityIds);
    const isOpen = entityIds.every((id) => next.tabs.some((tab) => tab.entityId === id));
    if (isOpen && entityIds.length > 0) apply(next);
    return isOpen;
  }

  // #region Entries renamed or gone
  /** New entity IDs by the old one, for what still comes in about the old one. */
  const movedIds = new Map<string, string>();

  /** An entry has a new entity ID: its tab goes on with it. Whoever renames selects the new ID. */
  function move({ from, to }: { from: string; to: string }): void {
    movedIds.set(from, to);
    list.value = moveEntry(list.value, { from, to });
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

  // #region What a tab remembers
  /** Notes how an entry is looked at now, in its tab. Nothing is remembered while the tabs rest. */
  function remember({ entityId, ...memory }: { entityId: string } & Partial<TabMemory>): void {
    if (!isLive.value) return;
    // The detail notes the place it was scrolled to once the new ID shows, still under the old one
    const movedId = tabWith(list.value, entityId) ? null : movedIds.get(entityId);
    list.value = rememberIn(list.value, { entityId: movedId ?? entityId, ...memory });
  }

  /**
   * How the open entry was left, to show it that way again; null for one just opened. While the tabs
   * rest that is only the tab a way back leads to, and only once.
   */
  function takeMemory(entityId: string): TabMemory | null {
    const tab = current.value;
    if (tab.entityId !== entityId) return null;
    if (!isLive.value) resting.value = rememberIn(resting.value, { entityId, view: null });

    const { view, scrollTop, runId } = tab;
    return { view, scrollTop, runId };
  }

  /** A link to another detail: it opens with a way back to where the link was. */
  function jump({ from, to }: { from: TrailStep; to: string }): void {
    const target = isLive.value ? list : resting;
    target.value = jumpTo(target.value, { from, to });
    select(to);
  }

  /** "← …": to an entry, a card or a blueprint; `left` is the way that is left from there. */
  function goBack({ step, left }: { step: AnyStep; left: readonly AnyStep[] }): void {
    const target = isLive.value ? list : resting;
    if (isEntryStep(step)) {
      target.value = stepBack(target.value, { step, left });
      select(step.entityId);
      return;
    }

    target.value = withTrail(target.value, left);
    pickPage(step);
    isEmptyInFront.value = false;
    select(null);
  }
  // #endregion What a tab remembers

  return {
    isEnabled,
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
    dropGone,
    remember,
    takeMemory,
    jump,
    goBack,
  };
});

/** A list of one, on what is open, nothing known about it. */
function restingOn(entityId: string | null): TabList {
  const start = emptyTabList();
  return { ...start, tabs: [{ ...freshContent(entityId), key: start.activeKey }] };
}
