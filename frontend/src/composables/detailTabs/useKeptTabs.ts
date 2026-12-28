import { computed, nextTick, shallowRef, watch, type ComputedRef, type ShallowRef } from "vue";

import { usePreference } from "@/composables/usePreference";
import { PREFERENCES } from "@/constants/preferences";
import { i18n } from "@/i18n";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useToastStore } from "@/stores/toastStore";
import { readStoredTabs, tabListOf, toStoredTabs } from "@/utils/detailTabs/storedTabs";
import { emptyTabList, type TabList } from "@/utils/detailTabs/tabList";
import type { EntityIdMove } from "@/utils/drafts";
import {
  isSameThing,
  listChanges,
  type Listed,
  type ListChanges,
  type NewId,
} from "@/utils/entries/listChanges";
import { newIdText } from "@/utils/entries/newIdText";
import { LIST_STATE } from "@/utils/live/haList";

import { useKnownEntries } from "./useKnownEntries";

type KeepOptions = {
  list: ShallowRef<TabList>;
  /** Hints only while the tabs count: nobody sees the others. */
  isLive: ComputedRef<boolean>;
  /** Closes the tabs of entries that are gone. */
  dropGone: (entityIds: readonly string[]) => void;
  /** Entries have new entity IDs: their tabs go on with them. */
  follow: (moves: readonly EntityIdMove[]) => void;
};

/** A restored tab, by the key it has in the list. */
type RestoredTab = Listed & { key: number };

/**
 * The open tabs outlive a reload (part of `detailTabsStore`), on this device. A one-way street: the
 * browser's storage is read once, at the start, and only written after that, so another window that
 * writes it never changes the tabs of this one.
 *
 * What was read are only IDs: the entity ID, and HA's own one, which tells the entry apart when the
 * entity ID was handed on in HA while the page was closed (Fund 132). A tab waits, without a name,
 * until HA's lists know it or can say that it is gone: a list that failed or came while HA was
 * starting closes nothing. Until then nothing is written either, so a start without HA loses no tab.
 */
export function useKeptTabs() {
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const toasts = useToastStore();
  const { listedAt } = useKnownEntries();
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

  /** Restored tabs no complete list was asked about yet. */
  const unchecked = shallowRef<readonly RestoredTab[]>(
    start.tabs.flatMap(({ entityId, key }, place) =>
      entityId === null
        ? []
        : [{ key, entityId, name: entityId, registryId: read?.registryIds[place] ?? undefined }],
    ),
  );
  const isWaiting = computed(() => unchecked.value.length > 0);

  /** Restored, and no list has shown it so far: its tab has nothing to show yet. */
  function isWaitingFor(entityId: string | null): boolean {
    const restored = unchecked.value.find((tab) => tab.entityId === entityId);
    if (!restored) return false;
    const listed = listedAt(restored.entityId);
    return !listed || !isSameThing(listed, restored);
  }

  /** What became of the restored ones; null as long as the lists cannot tell. */
  const changes = computed((): ListChanges<RestoredTab> | null => {
    if (entriesStore.listState !== LIST_STATE.whole) return null;
    const isPlain = unchecked.value.some(
      (tab) => !entriesStore.entries.some((entry) => isSameThing(entry, tab)),
    );
    if (isPlain && lookups.listState !== LIST_STATE.whole) return null;

    // Entries last: what they say of an entity ID counts more than an older list of entities
    const next = [...lookups.entities, ...lookups.disabledEntities, ...entriesStore.entries];
    return listChanges({ previous: unchecked.value, next });
  });

  /** Follows the open tabs from now on: checks the restored ones once, then keeps every change. */
  function keep({ list, isLive, dropGone, follow }: KeepOptions): void {
    const asText = (tabs: TabList) =>
      toStoredTabs(tabs, (entityId) => listedAt(entityId)?.registryId);
    const now = computed(() => asText(list.value));
    const isKept = shallowRef(false);

    function startKeeping(): void {
      isKept.value = true;
      // The first start leaves the storage empty until a tab changes
      if (raw !== "" || now.value !== asText(start)) stored.value = now.value;
    }

    /** Still in its tab: not closed since, and not followed already while the lists came in. */
    const isUntouched = ({ entityId, key }: RestoredTab): boolean =>
      list.value.tabs.some((tab) => tab.key === key && tab.entityId === entityId);

    /** Renamed in HA while the page was closed: the tab stays, and says so like one that was open. */
    function followNewIds(news: readonly NewId[]): void {
      if (news.length === 0) return;
      follow(news);
      if (!isLive.value) return;

      const told = news.map(({ name, to }) => ({ name, to, hadEdits: false }));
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

    // After the tick, once: a list and the tab that follows it change one after the other, and the
    // storage ref misses a second value in the tick it has just written in
    watch(now, async () => {
      await nextTick();
      if (isKept.value) stored.value = now.value;
    });

    if (isUnreadable && isLive.value) {
      toasts.show({ text: t("openTabs.notRestored"), tone: "info" });
    }
    if (!isWaiting.value) return startKeeping();

    watch(
      changes,
      (found) => {
        if (found === null || isKept.value) return;
        const open = new Set(unchecked.value.filter(isUntouched).map(({ entityId }) => entityId));
        unchecked.value = [];
        // The gone ones first: a renamed one may have an ID of theirs by now
        closeGone(found.gone.map(({ entityId }) => entityId).filter((id) => open.has(id)));
        followNewIds(found.renamed.filter(({ from }) => open.has(from)));
        startKeeping();
      },
      { immediate: true },
    );
  }

  return { start, isWaiting, isWaitingFor, keep };
}
