import { useEventListener } from "@vueuse/core";
import { onBeforeUnmount, onMounted, watch, type Ref } from "vue";

import { useDetailTabsStore } from "@/stores/detailTabsStore";

type UseKeptScrollOptions = {
  /** The box of the detail that scrolls. */
  box: Readonly<Ref<HTMLElement | null>>;
  entityId: () => string | null;
};

/**
 * An open tab comes back where it was scrolled to. The place is read when its entry is left, and set
 * once the content is long enough again: a flow or a list may still be loading. The user's own
 * scrolling, clicking or typing ends the waiting. An entry just opened leaves the box as it is.
 */
export function useKeptScroll({ box, entityId }: UseKeptScrollOptions): void {
  const detailTabs = useDetailTabsStore();
  let shownId: string | null = null;
  /** The place still to be reached; null when there is nothing (more) to do. */
  let wanted: number | null = null;
  const content = new MutationObserver(reach);

  function stop(): void {
    wanted = null;
    content.disconnect();
  }

  function reach(): void {
    const element = box.value;
    if (!element || wanted === null) return;

    element.scrollTop = wanted;
    if (element.scrollHeight - element.clientHeight >= wanted) stop();
  }

  function leave(): void {
    const element = box.value;
    // Folded away the box has no height and says 0: what is known stays
    if (shownId !== null && element && element.clientHeight > 0) {
      detailTabs.remember({ entityId: shownId, scrollTop: wanted ?? element.scrollTop });
    }
    stop();
  }

  function arrive(): void {
    shownId = entityId();
    const { current } = detailTabs;
    wanted = current.entityId === shownId ? current.scrollTop : null;
    if (wanted === null || !box.value) return;

    content.observe(box.value, { childList: true, subtree: true });
    reach();
  }

  // Before the page changes: the box still shows the entry that is left
  watch(entityId, leave);
  watch(entityId, arrive, { flush: "post" });
  onMounted(arrive);
  onBeforeUnmount(leave);
  useEventListener(box, ["wheel", "pointerdown", "keydown"], stop, { passive: true });
}
