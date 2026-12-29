import { useTimeoutFn } from "@vueuse/core";
import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";

import { EARLIER_NOTE_DELAY_MS } from "@/composables/detailCache/useReconciling";
import { fetchEntryDetails } from "@/services/entriesService";
import { isSameThing, type ThingRef } from "@/utils/entries/listChanges";

import { BUSY_KEY, useBusyStore } from "./busyStore";
import { createFreshLoadOf } from "./freshLoadOf";

/** Why the aliases cannot be changed right now. */
export type AliasBlock = "checking" | "away";

/**
 * The aliases of the open entry; HA sends them only for one entry at a time. They are saved as a
 * whole list, so a list that is not HA's of now would delete there what it lacks: only the answer to
 * the last question counts, and `block` says when there is none.
 */
export const useEntryAliasesStore = defineStore("entryAliases", () => {
  const busy = useBusyStore();
  /** null until HA has answered. */
  const aliases = ref<string[] | null>(null);
  const hasFailed = ref(false);
  /** Saved, and HA has not been asked since: it may have refused, or cleaned the list. */
  const isUnproven = ref(false);
  const shown = ref<ThingRef | null>(null);
  /** Counts what makes every answer asked for before it an old one. */
  let turn = 0;

  // Read again after every change in HA, mostly within a blink: the button would only flicker
  const takesLong = ref(false);
  const { start, stop } = useTimeoutFn(() => (takesLong.value = true), EARLIER_NOTE_DELAY_MS, {
    immediate: false,
  });
  function settle(): void {
    stop();
    takesLong.value = false;
  }

  const isSaving = computed(
    () => shown.value !== null && busy.isBusy(BUSY_KEY.save(shown.value.entityId)),
  );

  const reading = createFreshLoadOf({
    read: async (entityId) => {
      const askedIn = turn;
      start();
      const details = await fetchEntryDetails(entityId);
      return () => {
        settle();
        // Older than a save: the end of the save asks once more
        if (askedIn !== turn || isSaving.value) return;
        aliases.value = details.aliases;
        hasFailed.value = false;
        isUnproven.value = false;
      };
    },
    onError: (error) => {
      settle();
      hasFailed.value = true;
      console.error("Loading the aliases failed", error);
    },
  });

  function readAnew(): void {
    turn += 1;
    void reading.refresh();
  }

  // Whether HA took it or not, only HA knows the list now. Sync: a save may fail at once
  watch(isSaving, (saves, saved) => saved && !saves && readAnew(), { flush: "sync" });

  function forget(): void {
    settle();
    turn += 1;
    aliases.value = null;
    hasFailed.value = false;
    isUnproven.value = false;
  }

  /** The entry on the page, also the same one after every change in HA: reads its aliases. */
  function open(entry: ThingRef): void {
    const isSame = shown.value?.entityId === entry.entityId && isSameThing(shown.value, entry);
    if (!isSame) forget();
    shown.value = { entityId: entry.entityId, registryId: entry.registryId };
    void reading.load(entry.entityId);
  }

  /** Its page was left: nothing is asked any more. Another one opened meanwhile stays. */
  function close(entityId: string): void {
    if (shown.value?.entityId !== entityId) return;
    forget();
    shown.value = null;
    void reading.load(null);
  }

  /** What is being saved stands there at once; it can be built on only once HA has told its list. */
  function showSaved(next: string[]): void {
    aliases.value = next;
    isUnproven.value = true;
  }

  const block = computed((): AliasBlock | null => {
    if (hasFailed.value) return "away";
    return isUnproven.value || takesLong.value ? "checking" : null;
  });

  /** The minute: only what failed is asked for once more. */
  const loadIfFailed = (): void => reading.loadIfOwed();

  return { aliases, block, open, close, showSaved, loadIfFailed };
});
