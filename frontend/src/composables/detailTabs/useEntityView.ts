import { ref, watch, type Ref } from "vue";

import { DETAIL_TAB, type DetailTab } from "@/constants/entries";
import { useDetailTabsStore } from "@/stores/detailTabsStore";

import { useKeptScroll } from "./useKeptScroll";

/** The tabs inside the detail of a plain entity. */
const ENTITY_VIEWS: DetailTab[] = [DETAIL_TAB.properties, DETAIL_TAB.dependencies];

type UseEntityViewOptions = {
  entityId: () => string;
  /** The box of the detail that scrolls. */
  box: Readonly<Ref<HTMLElement | null>>;
};

/**
 * The tab inside the detail of a plain entity ("Eigenschaften", "Abhängigkeiten"). It stays when
 * another entity opens, like between entries; an open tab comes back on its own, and "← …" after a
 * jump by link returns to the one the jump started from.
 */
export function useEntityView({ entityId, box }: UseEntityViewOptions): {
  views: DetailTab[];
  activeTab: Ref<DetailTab>;
} {
  const detailTabs = useDetailTabsStore();
  const activeTab = ref<DetailTab>(DETAIL_TAB.properties);
  /** The entity `activeTab` belongs to; for a moment another one than the open one. */
  let startedId: string | null = null;

  function keep(): void {
    if (startedId === entityId()) {
      detailTabs.remember({ entityId: startedId, view: activeTab.value });
    }
  }

  watch(
    entityId,
    (id) => {
      const view = detailTabs.takeMemory(id)?.view;
      if (view && ENTITY_VIEWS.includes(view)) activeTab.value = view;
      startedId = id;
      keep();
    },
    { immediate: true },
  );
  // At once, so nothing is lost when the entity changes in the same go
  watch([activeTab, () => detailTabs.isLive], keep, { flush: "sync" });
  useKeptScroll({ box, entityId });

  return { views: ENTITY_VIEWS, activeTab };
}
