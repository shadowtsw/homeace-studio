import { watch } from "vue";

import { useAuthStore } from "@/stores/authStore";
import { useDetailCacheStore } from "@/stores/detailCacheStore";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useSettingsStore } from "@/stores/settingsStore";

import { useUnsavedWork } from "./useUnsavedWork";

/**
 * Looks after what the details remember (docs/features/detail-cache.md): entries with unsaved edits
 * and the open tabs stay longest, another language or another user empties it.
 */
export function useDetailCacheCare(): void {
  const cache = useDetailCacheStore();
  const detailTabs = useDetailTabsStore();
  const settings = useSettingsStore();
  const auth = useAuthStore();
  const { unsavedIds } = useUnsavedWork();

  watch(
    () => ({
      pinned: [...unsavedIds.value],
      open: detailTabs.tabs.flatMap(({ entityId }) => entityId ?? []),
    }),
    cache.protect,
    { immediate: true, flush: "sync" },
  );

  // HA's answers carry words in the language they were asked in
  watch(() => settings.locale, cache.clear, { flush: "sync" });

  // Logging out puts a fresh page in place of this one, in every window; until it is there nothing
  // of this user is left to show. The same when another user is logged in
  watch(
    () => auth.isLeaving || auth.sessionState === "otherUser",
    (isOver) => isOver && cache.clear(),
    { flush: "sync" },
  );
}
