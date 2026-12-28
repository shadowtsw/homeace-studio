import { useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { onMounted, watch } from "vue";

import { DELETABLE_FLOW_DOMAINS } from "@/constants/entries";
import { useAiStore } from "@/stores/aiStore";
import { useBatteryStore } from "@/stores/batteryStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useCleanupStore } from "@/stores/cleanupStore";
import { useDependenciesStore } from "@/stores/dependenciesStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntityExtrasStore } from "@/stores/entityExtrasStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useEntryAreasStore } from "@/stores/entryAreasStore";
import { useFoldersStore } from "@/stores/foldersStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useTracesStore } from "@/stores/tracesStore";

import { useListRetry } from "./useListRetry";

/** How often battery levels are read again while the page is open. */
const BATTERY_REFRESH_MS = 60_000;
const VISIBLE = "visible";

/**
 * Loads what the studio page shows once it is mounted, and reloads what is made from the entries
 * (proposals, check-up, dependencies, runs, areas, …) whenever more than a state may have changed.
 */
export function useStudioLoading(): void {
  const entriesStore = useEntriesStore();
  const foldersStore = useFoldersStore();
  const lookups = useLookupsStore();
  const editor = useEditorStore();
  const ai = useAiStore();
  const cleanup = useCleanupStore();
  const checkup = useCheckupStore();
  const dependencies = useDependenciesStore();
  const traces = useTracesStore();
  const entryAreas = useEntryAreasStore();
  const battery = useBatteryStore();
  const entityExtras = useEntityExtrasStore();
  const blueprints = useBlueprintsStore();
  useListRetry();

  /** All but the blueprints: they are made from files, too, which costs HA a question for each. */
  function loadMade(): void {
    // Proposals follow the categories: after moves, renames and live updates from HA
    void cleanup.load();
    void checkup.load();
    void dependencies.refresh();
    void traces.refresh();
    void entryAreas.load();
    void battery.load();
  }

  /** What an earlier change asked for and did not get. */
  function loadOwed(): void {
    for (const store of [cleanup, checkup, dependencies, traces, entryAreas, battery, blueprints])
      store.loadIfOwed();
    editor.refreshFlowIfOwed();
    ai.loadPlansIfOwed();
  }

  watch(
    () => entriesStore.changeCount,
    () => {
      loadMade();
      // Who uses a blueprint changes with the entries (a new automation made from one)
      void blueprints.load();
      editor.refreshFlowIfOwed();
      ai.loadPlansIfOwed();
    },
  );

  // Something was only switched: the check-up says which automations are off and which runs failed,
  // and a script that ran says so only this way. Sync: two answers in a row are two lists of names
  watch(
    () => entriesStore.switched,
    (ids) => {
      const hasFlow = ids.some((id) => DELETABLE_FLOW_DOMAINS.includes(id.split(".")[0] ?? ""));
      if (hasFlow) void checkup.load();
      traces.refreshOf(ids);
      loadOwed();
    },
    { flush: "sync" },
  );

  // Battery levels and silent devices change without entry changes (sensor values are no live
  // updates on purpose): once a minute is enough for both. Not while the page is hidden (each load
  // reads the whole home in the backend, also on a wall tablet nobody looks at); back on screen it
  // loads at once.
  const batteryTimer = useIntervalFn(() => void battery.load(), BATTERY_REFRESH_MS);
  const visibility = useDocumentVisibility();
  watch(visibility, (current) => {
    if (current !== VISIBLE) {
      batteryTimer.pause();
      return;
    }
    void battery.load();
    batteryTimer.resume();
  });

  onMounted(() => {
    void entriesStore.load();
    void foldersStore.load();
    void lookups.load();
    // Plain entities: counts on the filter and their folders in the tree
    void lookups.loadEntities();
    // Stars of entities in the list and their section in "Favoriten"
    void entityExtras.load();
    void ai.loadPlans();
    void battery.load();
    // "Ausführen" on the battery notification asks first; it needs to know which automation that is
    void battery.loadNotify();
  });
}
