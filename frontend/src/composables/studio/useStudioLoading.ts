import { useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { onMounted, watch } from "vue";

import { DELETABLE_FLOW_DOMAINS } from "@/constants/entries";
import { renewReading } from "@/services/snapshotService";
import { useAiStore } from "@/stores/aiStore";
import { useBatteryStore } from "@/stores/batteryStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useCleanupStore } from "@/stores/cleanupStore";
import { useDependenciesStore } from "@/stores/dependenciesStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntityExtrasStore } from "@/stores/entityExtrasStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useEntryAliasesStore } from "@/stores/entryAliasesStore";
import { useEntryAreasStore } from "@/stores/entryAreasStore";
import { useFoldersStore } from "@/stores/foldersStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useTracesStore } from "@/stores/tracesStore";
import { useVersionsStore } from "@/stores/versionsStore";

import { useDetailCacheCare } from "./useDetailCacheCare";
import { useDetailReturn } from "./useDetailReturn";
import { useListRetry } from "./useListRetry";

/** How often what HA does not tell is read again while the page is on screen. */
const UNHEARD_REFRESH_MS = 60_000;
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
  const entityDetail = useEntityDetailStore();
  const versions = useVersionsStore();
  const entryAliases = useEntryAliasesStore();
  const studio = useStudioStore();
  useListRetry();
  useDetailCacheCare();
  useDetailReturn();

  // Only the entry shown loads its runs; an open tab behind it asks HA nothing
  watch(() => studio.selectedEntityId, traces.leave);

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

  // HA tells nothing about battery levels, silent or unreachable devices, a device that was renamed
  // or moved, the members of a group, or an automation whose run failed: once a minute is enough.
  // Not while the page is hidden (each load reads the whole home in the backend, also on a wall
  // tablet nobody looks at); back on screen everything is read again (`useLiveUpdates`).
  async function loadUnheard(): Promise<void> {
    entriesStore.refreshIfOwed();
    // First, or what follows is made from a reading of up to 20 s ago; without an answer it still is
    await renewReading().catch((error) => console.error("Renewing the reading failed", error));
    loadMade();
    void editor.refreshFlow();
    ai.loadPlansIfOwed();
    blueprints.loadIfOwed();
    // HA tells their changes; only a failed request would leave them locked in a quiet home (Fund 146)
    entityDetail.loadIfFailed();
    versions.loadIfFailed();
    entryAliases.loadIfFailed();
  }
  const visibility = useDocumentVisibility();
  const timer = useIntervalFn(loadUnheard, UNHEARD_REFRESH_MS, {
    immediate: visibility.value === VISIBLE,
  });
  watch(visibility, (current) => {
    if (current !== VISIBLE) {
      timer.pause();
      return;
    }
    void battery.load();
    timer.resume();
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
