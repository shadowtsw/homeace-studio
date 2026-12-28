import {
  useDocumentVisibility,
  useEventListener,
  useIntervalFn,
  useWindowFocus,
} from "@vueuse/core";
import { ref, watch } from "vue";

import { useDragSession } from "@/composables/dragDrop/useDragSession";
import { DETAIL_CACHE_SWEEP_MS } from "@/constants/detailCache";
import { useDetailCacheStore } from "@/stores/detailCacheStore";
import { useStudioStore } from "@/stores/studioStore";

const VISIBLE = "visible";

/**
 * The 60 minutes of what the details remember (docs/features/detail-cache.md): working in the window
 * starts them again. Whoever comes back after longer finds the open entry as it was; it says that it
 * is from before and asks HA. Within the time nothing is asked. What nobody uses is thrown away.
 */
export function useDetailReturn(): void {
  const cache = useDetailCacheStore();
  const studio = useStudioStore();
  const { active: drag } = useDragSession();
  const visibility = useDocumentVisibility();
  const isFocused = useWindowFocus();

  /** Somebody is here (again); looked at once nothing is dragged. */
  const hasSign = ref(false);
  watch([hasSign, drag], () => {
    if (!hasSign.value || drag.value) return;
    hasSign.value = false;
    const entityId = studio.selectedEntityId;
    // Asking counts as a use: a second sign right after finds nothing more to do
    if (entityId && cache.isExpired(entityId)) cache.reconcile(entityId);
    else if (entityId) cache.touch(entityId);
  });

  // A window on the second screen is on view all the time and only gets the focus back; inside HA
  // one that comes back on view may get it with the first click only
  watch([visibility, isFocused], ([seen, focused], [wasSeen]) => {
    if (seen === VISIBLE && (focused || wasSeen !== VISIBLE)) hasSign.value = true;
  });
  // Anywhere in the window: pickers and dialogs of the open entry are not inside its details
  useEventListener(
    window,
    ["input", "change", "keydown", "pointerdown"],
    () => (hasSign.value = true),
    { capture: true, passive: true },
  );

  const sweep = (): void => cache.sweep(studio.selectedEntityId);
  const timer = useIntervalFn(sweep, DETAIL_CACHE_SWEEP_MS);
  watch(visibility, (seen) => {
    if (seen !== VISIBLE) return timer.pause();
    sweep();
    timer.resume();
  });
}
