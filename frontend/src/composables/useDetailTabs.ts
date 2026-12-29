import { computed, ref, watch, type Ref } from "vue";

import { useKeptScroll } from "@/composables/detailTabs/useKeptScroll";
import { DETAIL_TAB, type DetailTab } from "@/constants/entries";
import { valueHelperKindOf } from "@/core/helpers/helperValue";
import { useDependenciesStore } from "@/stores/dependenciesStore";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useTracesStore } from "@/stores/tracesStore";
import type { Entry } from "@/types/entry";
import { startTab } from "@/utils/entries/detailTab";

/** Kinds that have a flow (triggers, conditions, actions) to show. */
const FLOW_KINDS = ["automation", "script"];

type UseDetailTabsOptions = {
  entry: Ref<Entry | null>;
  /** The box of the detail that scrolls. */
  box: Readonly<Ref<HTMLElement | null>>;
};

/**
 * The tabs of the open entry: which ones it has, the active one, and the count on the dependencies
 * tab. A newly opened entry starts on the tab the user picked last if it has it, else on its first
 * tab (its flow, a helper's settings or a scene's states). One that is open in one of the open tabs
 * of the column (detailTabsStore) comes back as it was left: its tab, its run and its place.
 */
export function useDetailTabs({ entry, box }: UseDetailTabsOptions) {
  const deps = useDependenciesStore();
  const traces = useTracesStore();
  const detailTabs = useDetailTabsStore();

  const hasFlow = computed(() => FLOW_KINDS.includes(entry.value?.kind ?? ""));
  const isHelper = computed(() => entry.value?.kind === "helper");
  const tabs = computed((): DetailTab[] => {
    if (hasFlow.value) {
      return [
        DETAIL_TAB.flow,
        DETAIL_TAB.properties,
        DETAIL_TAB.history,
        DETAIL_TAB.versions,
        DETAIL_TAB.dependencies,
      ];
    }
    if (isHelper.value) {
      // Only helpers that hold a value: not on/off, button, schedule or group
      const value = valueHelperKindOf(entry.value?.entityId ?? "") ? [DETAIL_TAB.value] : [];
      return [DETAIL_TAB.settings, ...value, DETAIL_TAB.properties, DETAIL_TAB.dependencies];
    }
    if (entry.value?.kind === "scene") {
      return [
        DETAIL_TAB.states,
        DETAIL_TAB.properties,
        DETAIL_TAB.versions,
        DETAIL_TAB.dependencies,
      ];
    }
    return [DETAIL_TAB.properties, DETAIL_TAB.dependencies];
  });
  const activeTab = ref<DetailTab>(DETAIL_TAB.flow);
  /**
   * The tab the user picked last. It stays when the next entry lacks it, so clicking from an
   * automation's history over a helper to the next automation lands on the history again.
   */
  const pickedTab = ref<DetailTab | null>(null);

  function selectTab(tab: DetailTab): void {
    activeTab.value = tab;
    pickedTab.value = tab;
  }

  /** The entry `activeTab` and the shown run belong to; for a moment another one than the open one. */
  let startedId: string | null = null;

  function keep(): void {
    if (!startedId || startedId !== entry.value?.entityId) return;
    detailTabs.remember({
      entityId: startedId,
      view: activeTab.value,
      runId: traces.shownRunId,
    });
  }

  // A newly opened entry starts on its tab, shows no run on its flow, and its dependencies load.
  // "← …" after a jump by link returns to the tab the jump started from.
  watch(
    () => entry.value?.entityId,
    (entityId) => {
      const memory = entityId ? detailTabs.takeMemory(entityId) : null;
      const view = memory?.view;
      activeTab.value =
        (view && tabs.value.includes(view) ? view : null) ??
        startTab({ tabs: tabs.value, preferred: pickedTab.value }) ??
        DETAIL_TAB.properties;
      traces.showOnFlow(null);
      if (entityId && memory?.runId) void traces.showAgain({ entityId, runId: memory.runId });
      startedId = entityId ?? null;
      keep();
      void deps.load(entityId ?? null);
    },
    { immediate: true },
  );

  // At once, so nothing is lost when the entry changes in the same go
  watch([activeTab, () => traces.shownRunId, () => detailTabs.isLive], keep, { flush: "sync" });
  useKeptScroll({ box, entityId: () => entry.value?.entityId ?? null });

  /** "Im Ablauf zeigen" from the history: the flow tab, with the run on its blocks. */
  function showRunOnFlow(runId: string): void {
    traces.showOnFlow(runId);
    selectTab(DETAIL_TAB.flow);
  }

  /** Uses and users together, for the tab badge. */
  const dependencyCount = computed(() => {
    const current = deps.current;
    if (!current || current.entityId !== entry.value?.entityId) return 0;
    return current.uses.length + current.usedBy.length;
  });

  return { hasFlow, tabs, activeTab, selectTab, showRunOnFlow, dependencyCount };
}
