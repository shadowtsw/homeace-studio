import { useMediaQuery } from "@vueuse/core";
import { defineStore } from "pinia";
import { computed, ref, shallowRef, watch } from "vue";

import { NO_OPEN_TABS_MEDIA_QUERY } from "@/constants/detailTabs";
import { CATEGORY_FILTER } from "@/constants/entries";
import { ENTITY_ID } from "@/core/entityId";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { useStudioStore } from "@/stores/studioStore";
import {
  activateTab,
  activeTabOf,
  addTab,
  clearTab,
  closeTab,
  dropEntries,
  emptyTabList,
  moveEntry,
  openEntry,
  openInNewTabs,
  showInTab,
  type TabList,
} from "@/utils/detailTabs/tabList";

/** Nodes of the navigation that show a page of their own while no entry is open. */
const PAGE_CATEGORIES: readonly string[] = [CATEGORY_FILTER.checkup, CATEGORY_FILTER.blueprints];

/**
 * The open tabs of the detail column: several entries at once, one of them shown. These are neither
 * the tabs of the browser (authTabs) nor the tabs inside a detail (useDetailTabs: "Ablauf",
 * "Eigenschaften" …).
 *
 * One rule holds after every step: where the detail shows a tab (`isTabPlace`),
 * `studio.selectedEntityId` is the entry of the active tab. The app keeps opening entries through
 * `studio.selectEntry`; this store follows, and writes the selection only when the user acts on the
 * tabs themselves.
 */
export const useDetailTabsStore = defineStore("detailTabs", () => {
  const studio = useStudioStore();
  const fillStore = useBlueprintFillStore();
  const own = useOwnBlueprintStore();
  const isPhone = useMediaQuery(NO_OPEN_TABS_MEDIA_QUERY);

  /** Off until the row with the tabs is there: the detail then shows the one open entry. */
  const isEnabled = ref(false);
  /** Whether the tabs count. While they rest, this store neither follows nor writes the selection. */
  const isLive = computed(() => isEnabled.value && !isPhone.value);

  const list = shallowRef<TabList>(emptyTabList());
  const tabs = computed(() => list.value.tabs);
  const active = computed(() => activeTabOf(list.value));

  /**
   * Whether the detail shows a tab, perhaps an empty one, instead of a page without tabs: a
   * blueprint being filled in or made, a new group, and a card or a blueprint while no entry is
   * open. The tabs wait behind such a page as they are.
   */
  const isTabPlace = computed(() => {
    if (fillStore.fill || own.fresh) return false;
    if (studio.selectedEntityId !== null) return ENTITY_ID.test(studio.selectedEntityId);
    return !PAGE_CATEGORIES.includes(studio.category);
  });

  let isOwnWrite = false;

  /** The entry of the active tab becomes the open one. */
  function showActive(): void {
    isOwnWrite = true;
    try {
      studio.selectEntry(active.value.entityId);
    } finally {
      isOwnWrite = false;
    }
  }

  /** The user acts on the tabs: the list changes and the detail shows its active tab. */
  function apply(next: TabList): void {
    list.value = next;
    if (isLive.value) showActive();
  }

  /** The tabs take over what is open now, like a click on it. */
  function catchUp(): void {
    if (!isLive.value || !isTabPlace.value) return;
    if (studio.selectedEntityId === null) showActive();
    else list.value = openEntry(list.value, studio.selectedEntityId);
  }

  watch(
    () => studio.selectedEntityId,
    (entityId, previous) => {
      if (isOwnWrite || !isLive.value || !isTabPlace.value) return;

      if (entityId !== null) list.value = openEntry(list.value, entityId);
      // What was open is closed. After a page without a tab the tab comes back instead (below)
      else if (previous === active.value.entityId)
        list.value = clearTab(list.value, active.value.key);
    },
    { flush: "sync" },
  );
  // Tabs switched on, or a phone turned into a wide window
  watch(isLive, catchUp, { flush: "sync", immediate: true });
  // A page without tabs is left and nothing was opened: the tab behind it shows its entry again.
  // Not sync: leaving takes several steps (the page closes, the folder is chosen, an entry opens)
  watch(
    () => isTabPlace.value && studio.selectedEntityId === null && active.value.entityId !== null,
    catchUp,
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

  /** An entry has a new entity ID: its tab goes on with it. Whoever renames selects the new ID. */
  function move(change: { from: string; to: string }): void {
    list.value = moveEntry(list.value, change);
  }

  /** Entries deleted here or in HA: their tabs close, also those in the background. */
  function dropGone(entityIds: readonly string[]): void {
    const isShown = isTabPlace.value && studio.selectedEntityId === active.value.entityId;
    const next = dropEntries(list.value, new Set(entityIds));
    if (isShown) apply(next);
    else list.value = next;
  }

  return {
    isEnabled,
    isLive,
    isTabPlace,
    tabs,
    active,
    add,
    activate,
    close,
    replace,
    openMany,
    move,
    dropGone,
  };
});
