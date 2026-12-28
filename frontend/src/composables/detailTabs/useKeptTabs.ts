import { computed, shallowRef, watch, type ComputedRef, type ShallowRef } from "vue";

import { useNewIds, type NewId } from "@/composables/studio/useNewIds";
import { usePreference } from "@/composables/usePreference";
import { PREFERENCES } from "@/constants/preferences";
import { i18n } from "@/i18n";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useToastStore } from "@/stores/toastStore";
import { readStoredTabs, tabListOf, toStoredTabs } from "@/utils/detailTabs/storedTabs";
import { emptyTabList, type TabList } from "@/utils/detailTabs/tabList";
import type { EntityIdMove } from "@/utils/drafts";
import { newIdText } from "@/utils/entries/newIdText";
import { LIST_STATE } from "@/utils/live/haList";

import { useKnownEntries } from "./useKnownEntries";

type KeepOptions = {
  list: ShallowRef<TabList>;
  /** Hints only while the tabs count: nobody sees the others. */
  isLive: ComputedRef<boolean>;
  /** Closes the tabs of entries that are gone. */
  dropGone: (entityIds: readonly string[]) => void;
  /** An entry has a new entity ID: its tab goes on with it. */
  follow: (move: EntityIdMove) => void;
};

/**
 * The open tabs outlive a reload (part of `detailTabsStore`), on this device. A one-way street: the
 * browser's storage is read once, at the start, and only written after that, so another window that
 * writes it never changes the tabs of this one.
 *
 * What was read are only IDs. A tab waits, without a name, until HA's lists know its ID or can say
 * that it is gone: a list that failed or came while HA was starting closes nothing. Until then
 * nothing is written either, so a start without HA loses no tab.
 */
export function useKeptTabs() {
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const toasts = useToastStore();
  const { entryOf, knownOf } = useKnownEntries();
  const { newIdOf } = useNewIds();
  const { t } = i18n.global;

  // As text: the ref follows other windows, and what they write is never read here
  const stored = usePreference<string>({
    preference: PREFERENCES.openTabs,
    defaultValue: "",
    isWritingDefaults: false,
  });
  const raw = stored.value;
  const read = raw === "" ? null : readStoredTabs(raw);
  const isUnreadable = raw !== "" && read === null;
  const start: TabList = read ? tabListOf(read) : emptyTabList();

  /** Restored IDs no complete list was asked about yet. */
  const unchecked = shallowRef<readonly string[]>(
    start.tabs.flatMap(({ entityId }) => (entityId === null ? [] : [entityId])),
  );
  const isWaiting = computed(() => unchecked.value.length > 0);

  /** Restored, and no list has shown it so far: its tab has nothing to show yet. */
  function isWaitingFor(entityId: string | null): boolean {
    if (entityId === null || !unchecked.value.includes(entityId)) return false;
    return knownOf([entityId]).length === 0;
  }

  /** The restored IDs HA no longer has; null as long as the lists cannot tell. */
  const gone = computed((): readonly string[] | null => {
    if (entriesStore.listState !== LIST_STATE.whole) return null;
    const isPlain = unchecked.value.some((entityId) => !entryOf(entityId));
    if (isPlain && lookups.listState !== LIST_STATE.whole) return null;

    const known = new Set(knownOf(unchecked.value));
    return unchecked.value.filter((entityId) => !known.has(entityId));
  });

  /** Follows the open tabs from now on: checks the restored ones once, then keeps every change. */
  function keep({ list, isLive, dropGone, follow }: KeepOptions): void {
    const now = computed(() => toStoredTabs(list.value));
    const isKept = shallowRef(false);

    function startKeeping(): void {
      isKept.value = true;
      // The first start leaves the storage empty until a tab changes
      if (raw !== "" || now.value !== toStoredTabs(start)) stored.value = now.value;
    }

    /** Renamed in HA while the page was closed: the tab stays, and says so like one that was open. */
    function followNewIds(news: readonly NewId[]): void {
      const open = news.filter(({ from }) => list.value.tabs.some((tab) => tab.entityId === from));
      open.forEach(follow);
      if (open.length === 0 || !isLive.value) return;

      const told = open.map(({ name, to }) => ({ name, to, hadEdits: false }));
      toasts.show({ text: newIdText(told), tone: "info" });
    }

    function closeGone(entityIds: readonly string[]): void {
      const count = list.value.tabs.filter(
        ({ entityId }) => entityId !== null && entityIds.includes(entityId),
      ).length;
      if (count === 0) return;

      dropGone(entityIds);
      if (isLive.value) {
        toasts.show({ text: t("openTabs.restoredGone", { count }, count), tone: "info" });
      }
    }

    watch(now, (value) => {
      if (isKept.value) stored.value = value;
    });

    if (isUnreadable && isLive.value) {
      toasts.show({ text: t("openTabs.notRestored"), tone: "info" });
    }
    if (!isWaiting.value) return startKeeping();

    watch(
      gone,
      (entityIds) => {
        if (entityIds === null || isKept.value) return;
        unchecked.value = [];
        const news = entityIds.map(newIdOf);
        followNewIds(news.filter((move) => move !== null));
        closeGone(entityIds.filter((_, index) => !news[index]));
        startKeeping();
      },
      { immediate: true },
    );
  }

  return { start, isWaiting, isWaitingFor, keep };
}
