import { computed, watch, type ComputedRef } from "vue";

import { useOptionMarks } from "@/composables/flow/useOptionMarks";
import { useAttributeText } from "@/composables/texts/useAttributeText";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { useStateText } from "@/composables/texts/useStateText";
import { useLoadAgain } from "@/composables/studio/useLoadAgain";
import { isPassing } from "@/services/api";
import { useCheckupStore } from "@/stores/checkupStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { Entry } from "@/types/entry";
import { hasFormula, markFormulaChips } from "@/utils/flow/markFormulaChips";
import { markGoneChips } from "@/utils/flow/markGoneChips";
import { deviceDomainsIn, toDisplayFlow } from "@/utils/flow/toDisplayFlow";

/** Kinds whose flow the detail view shows. */
const FLOW_KINDS = ["automation", "script"];

/**
 * The flow of the open automation or script as the detail shows it. Opening the entry loads the
 * flow; the block catalog follows the UI language. Entities, areas, floors and labels show by name,
 * and entities the check-up found missing are marked.
 */
export function useDisplayFlow({ entry }: { entry: ComputedRef<Entry | null> }) {
  const editorStore = useEditorStore();
  const entriesStore = useEntriesStore();
  const settings = useSettingsStore();
  const lookups = useLookupsStore();
  const checkup = useCheckupStore();
  const flowTexts = useFlowTexts();
  const stateText = useStateText();
  const attributeText = useAttributeText();

  // Opening an automation or script loads its flow; anything else clears it.
  watch(
    () => entry.value?.entityId,
    (entityId) => {
      const current = entry.value;

      if (entityId && current && FLOW_KINDS.includes(current.kind)) {
        void editorStore.loadFlow(entityId);
      } else {
        editorStore.clearFlow();
      }
    },
    { immediate: true },
  );

  // HA was starting (also "gone": it has the list before its flows) – then the flow comes by itself
  useLoadAgain({
    isFailed: () => editorStore.isFlowGone || isPassing(editorStore.flowError),
    load: async () => {
      if (entry.value) await editorStore.loadFlow(entry.value.entityId, { isQuiet: true });
    },
  });

  // Block names come from HA in the UI language.
  const loadCatalog = () => editorStore.loadCatalog(settings.locale);
  watch(() => settings.locale, loadCatalog, { immediate: true });

  /** Block types in the UI language; null until HA sent them. */
  const catalog = computed(() => editorStore.catalogs[settings.locale] ?? null);

  // HA's words of device blocks: for the integrations of the open flow, in the UI language.
  const deviceDomains = computed(() => deviceDomainsIn(editorStore.editedFlow?.config ?? {}));
  const loadDeviceWords = () =>
    editorStore.loadDeviceWords({ language: settings.locale, domains: deviceDomains.value });
  watch(
    // As text, so an edit elsewhere in the flow does not count as a change
    () => [settings.locale, ...deviceDomains.value].join(","),
    loadDeviceWords,
    { immediate: true },
  );
  // Both ask only for what is not there yet: after HA was away, a fresh list makes up for it
  watch(
    () => entriesStore.entries,
    () => void Promise.all([loadCatalog(), loadDeviceWords()]),
  );

  const shownFlow = computed(() => {
    const flow = editorStore.editedFlow;

    if (!flow || flow.entityId !== entry.value?.entityId) return null;

    // Entities picked in the editor are not in the flow's own name list yet; areas show by name.
    // An entry renamed meanwhile shows its new name, also in blocks the flow had (finding 10).
    const areaNames = Object.fromEntries(lookups.areas.map((area) => [area.areaId, area.name]));
    const entityNames = {
      ...areaNames,
      ...lookups.entityNames,
      ...flow.entityNames,
      ...lookups.entryNames,
    };

    const targetNames = {
      floors: Object.fromEntries(lookups.floors.map((floor) => [floor.floorId, floor.name])),
      labels: Object.fromEntries(lookups.labels.map((label) => [label.labelId, label.name])),
      tags: Object.fromEntries(lookups.tags.map((tag) => [tag.tagId, tag.name])),
    };

    const display = toDisplayFlow({
      flow: { ...flow, entityNames },
      catalog: catalog.value,
      texts: flowTexts.value,
      targetNames,
      stateText,
      attributeText,
      deviceWords: editorStore.deviceWords[settings.locale],
      doubleNameIds: lookups.doubleNameIds,
    });
    // Entities the check-up found missing show in red.
    const gone = new Set(
      checkup
        .findingsFor(flow.entityId)
        .filter((finding) => finding.kind === "gone")
        .flatMap((finding) => finding.refs.map((ref) => ref.entityId)),
    );

    if (!display) return display;

    // Formulas read as words where they can, and turn red for an entity HA does not have (#7)
    return markFormulaChips({
      flow: markGoneChips({ flow: display, gone }),
      known: lookups.knownEntities,
      names: entityNames,
      doubleNameIds: lookups.doubleNameIds,
    });
  });

  const displayFlow = useOptionMarks(shownFlow);

  // Telling a typo in a formula needs the entity list; it loads once, like for the pickers
  watch(
    () => (displayFlow.value ? hasFormula(displayFlow.value) : false),
    (isNeeded) => {
      if (isNeeded) void lookups.loadEntities();
    },
    { immediate: true },
  );

  return { displayFlow, catalog };
}
