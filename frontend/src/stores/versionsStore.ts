import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { useLoadAgain } from "@/composables/studio/useLoadAgain";
import { DETAIL_KIND } from "@/constants/detailCache";
import { isPassing } from "@/services/api";
import {
  closeOpenVersion,
  fetchVersions,
  nameVersion,
  restoreVersion,
  type RestoredVersions,
  type VersionsView,
} from "@/services/versionsService";
import type { ThingRef } from "@/utils/entries/listChanges";
import { LIST_STATE } from "@/utils/live/haList";

import { useDetailCacheStore } from "./detailCacheStore";
import { useEntriesStore } from "./entriesStore";
import { createFreshLoadOf } from "./freshLoadOf";
import { createRemembered } from "./remembered";

/**
 * Versions of the open automation, script or scene ("Git light"). Reloaded when the entry changes
 * and after every save, so the list and the footer note always show the open version.
 */
export const useVersionsStore = defineStore("versions", () => {
  const current = ref<VersionsView | null>(null);
  const hasError = ref(false);
  /** It failed because HA was away or starting; then it also says "no versions here" for a moment. */
  const isWorthAgain = ref(false);
  /** The entry HomeAce Studio saved last; the footer says which version the save went into. */
  const lastSavedEntityId = ref<string | null>(null);
  /** HA's own ID of it when its versions were read: they are brought back into no other entry. */
  let ownId: string | undefined;

  const remembered = createRemembered<VersionsView>({
    kind: DETAIL_KIND.versions,
    load: () => reading.refresh(),
  });
  const reading = createFreshLoadOf({
    read: async (entityId) => {
      const request = remembered.ask(entityId);
      const view = await fetchVersions(entityId);
      return () => {
        current.value = remembered.keep(request, view);
        hasError.value = false;
      };
    },
    onError: (error) => {
      console.error("Loading the versions failed", error);
      const after = remembered.fail(reading.wanted(), error);
      if (after === "kept") return;
      if (after === "dropped") current.value = null;
      hasError.value = true;
      isWorthAgain.value = isPassing(error) || useEntriesStore().listState === LIST_STATE.starting;
    },
  });
  /** Not for another try after a failure: the tab keeps saying so until an answer is here. */
  const isLoading = computed(() => reading.isLoading.value && !hasError.value);

  /** `isQuiet`: another try after a failure. */
  async function load(entityId: string | null, { isQuiet = false } = {}): Promise<void> {
    ownId = useEntriesStore().entries.find((entry) => entry.entityId === entityId)?.registryId;
    isWorthAgain.value = false;
    if (current.value?.ref.entityId !== entityId) current.value = remembered.open(entityId);
    if (!isQuiet) hasError.value = false;
    await reading.load(entityId);
  }

  const tryAgain = useLoadAgain({
    isFailed: () => isWorthAgain.value,
    load: () => load(reading.wanted(), { isQuiet: true }),
  });

  /** The minute: only what failed is asked for once more, whether something from before is shown or not. */
  function loadIfFailed(): void {
    tryAgain();
    remembered.askAgain();
  }

  /** After a save in HomeAce Studio: reload, and let the footer tell which version it joined. */
  async function noteSaved(entityId: string): Promise<void> {
    lastSavedEntityId.value = entityId;
    await load(entityId);
  }

  /** HomeAce changed the versions, and this is what they are now. */
  function keep(view: VersionsView): void {
    remembered.put(view.ref.entityId, view);
    if (reading.wanted() === view.ref.entityId) current.value = view;
  }

  const meant = (entityId: string): ThingRef => ({ entityId, registryId: ownId });

  async function name(options: {
    versionId: string;
    name: string | null;
    confirmDrop?: boolean;
  }): Promise<void> {
    const wanted = reading.wanted();
    if (!wanted) return;
    keep(await nameVersion({ ...meant(wanted), ...options }));
  }

  async function closeOpen(): Promise<void> {
    const wanted = reading.wanted();
    if (!wanted) return;
    keep(await closeOpenVersion(meant(wanted)));
  }

  /** Brings a version back; the answer lists entity IDs that were replaced by their new ones. */
  async function restore(versionId: string): Promise<RestoredVersions | null> {
    const wanted = reading.wanted();
    if (!wanted) return null;
    const restored = await restoreVersion({ ...meant(wanted), versionId });
    // The flow from before must not come back, not even for a moment
    const cache = useDetailCacheStore();
    cache.forget([{ entityId: wanted }], [DETAIL_KIND.flow]);
    cache.markStale({ entityIds: [wanted] });
    const { renamed: _renamed, ...view } = restored;
    keep(view);
    lastSavedEntityId.value = null;
    return restored;
  }

  return {
    current,
    isLoading,
    hasError,
    lastSavedEntityId,
    load,
    loadIfFailed,
    noteSaved,
    name,
    closeOpen,
    restore,
  };
});
