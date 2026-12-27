<template>
  <BatteryHint :entity-id="entry.entityId" />
  <RunOverlayBar
    v-if="shownRun"
    :run="shownRun"
    :fit="traces.fitOf(shownRun)"
    :gap="blueprintRun.gap.value"
    @to-history="emit('toHistory')"
    @hide="traces.showOnFlow(null)"
  />
  <!-- Made from a blueprint: its values as tiles, the flow below (0.17 scene A4) -->
  <BlueprintValuesView
    v-if="editorStore.flow?.blueprint && !editorStore.isFlowLoading"
    :entry="entry"
    :is-technical-details-visible="isTechnicalDetailsVisible"
    :own-mode="editorStore.flow?.ownMode ?? null"
  />
  <FlowView
    v-else
    :entity-id="entry.entityId"
    :flow="displayFlow"
    :kind="entry.kind === 'script' ? 'script' : 'automation'"
    :is-loading="editorStore.isFlowLoading"
    :has-error="editorStore.hasFlowError"
    :error-text="flowErrorText"
    :is-gone="editorStore.isFlowGone || editorStore.isFlowDisabledElsewhere"
    :gone-text="editorStore.isFlowDisabledElsewhere ? t('flow.disabledElsewhere') : null"
    :is-editable="editorStore.flow?.isEditable ?? false"
    :blueprint="editorStore.flow?.blueprint ?? null"
    :has-unsafe-number="editorStore.flow?.hasUnsafeNumber ?? false"
    :is-technical-details-visible="isTechnicalDetailsVisible"
    :catalog="catalog"
    :area-id="entry.area?.areaId ?? null"
    :run-states="shownRunStates"
    @change="(change) => editorStore.applyChange(change, devices)"
  />
</template>

<script setup lang="ts">
import { computed, provide } from "vue";
import { useI18n } from "vue-i18n";

import BatteryHint from "@/components/battery/BatteryHint.vue";
import BlueprintValuesView from "@/components/blueprints/fill/BlueprintValuesView.vue";
import { FLOW_HA_PAGE, FLOW_TEMPLATES } from "@/composables/flow/flowEditing";
import FlowView from "@/components/flow/FlowView.vue";
import RunOverlayBar from "@/components/history/RunOverlayBar.vue";
import { useBlueprintRun } from "@/composables/flow/useBlueprintRun";
import { useRunFolds } from "@/composables/flow/useRunFolds";
import { ApiError } from "@/services/api";
import { useEditorStore } from "@/stores/editorStore";
import { useEventValuesStore } from "@/stores/eventValuesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useTracesStore } from "@/stores/tracesStore";
import type { DisplayFlow, EditorCatalog } from "@/types/editor";
import type { Entry } from "@/types/entry";
import { knownKeysOf } from "@/utils/flow/eventValues";
import { idNameOf, templatesOf } from "@/utils/flow/ownTriggerIds";
import type { EventDevices } from "@/utils/flow/triggerIdFollow";
import { runStatesFor } from "@/utils/runs/runStates";

/**
 * The flow tab of an automation or script. A run put on the flow from the history ("Im Ablauf
 * zeigen") marks its steps on the blocks; for an entry made from a blueprint on the blocks of the
 * blueprint's flow, as far as they are surely the steps HA ran (`useBlueprintRun`).
 */
const props = defineProps<{
  entry: Entry;
  /** The flow as shown; null while loading. */
  displayFlow: DisplayFlow | null;
  /** Block types for adding; null until HA sent them. */
  catalog: EditorCatalog | null;
  isTechnicalDetailsVisible: boolean;
}>();

const emit = defineEmits<{
  /** The run bar's way back to the history. */
  toHistory: [];
}>();

const editorStore = useEditorStore();
const lookups = useLookupsStore();
const traces = useTracesStore();
const eventValues = useEventValuesStore();
const messages = useMessagesStore();
const { t } = useI18n();

/** HA's answer was too large to read (backend ha.constants.ts): its text says where to edit it. */
const ANSWER_TOO_LARGE = "HA_ANSWER_TOO_LARGE";

const flowErrorText = computed(() => {
  const error = editorStore.flowError;
  if (!(error instanceof ApiError) || error.messageId !== ANSWER_TOO_LARGE) return null;
  return messages.textFor({ error, fallback: t("flow.failed") });
});

// A trigger ID HomeAce gave follows kind and device (0.17.0, Fund 33): the device's name for it,
// the value names its checks keep (review K3), and the formulas that keep the ID as it is
const entityAt = (entityId: string) => lookups.entities.find((item) => item.entityId === entityId);
const devices: EventDevices = {
  nameOf: (entityId) => {
    const entity = entityAt(entityId);
    return entity ? idNameOf(entity) : null;
  },
  keysOf: (entityId) => {
    const entity = entityAt(entityId);
    return entity ? knownKeysOf({ entity, history: eventValues.historyOf(entityId) }) : null;
  },
};
provide(
  FLOW_TEMPLATES,
  computed(() => (editorStore.flow?.isEditable ? templatesOf(editorStore.editedFlow?.config) : [])),
);
// Where a block has a field only HA can set, it leads to HA's own editor (0.17.0, G7)
provide(
  FLOW_HA_PAGE,
  computed(() => props.entry.haPage),
);

/** The run shown on the flow, while it belongs to this entry. */
const shownRun = computed(() => {
  const history = traces.current;
  if (history?.entityId !== props.entry.entityId) return null;
  return history.runs.find((run) => run.runId === traces.shownRunId) ?? null;
});
// A run of an older flow, or one on unsaved edits, marks nothing: its paths may name blocks that
// never ran (the bar says so)
const shownRunStates = computed(() =>
  shownRun.value && traces.fitOf(shownRun.value) === "current" && props.displayFlow
    ? runStatesFor({ run: shownRun.value, flow: props.displayFlow })
    : null,
);
// Made from a blueprint: the page shows the blueprint's flow, the run goes onto its blocks
const blueprintRun = useBlueprintRun({
  entityId: () => props.entry.entityId,
  run: () => (editorStore.flow?.blueprint ? shownRun.value : null),
  ranFlow: () => props.displayFlow,
});
const isBlueprint = (): boolean => Boolean(editorStore.flow?.blueprint);
useRunFolds({
  flowId: () => props.entry.entityId,
  flow: () => (isBlueprint() ? blueprintRun.flow.value : props.displayFlow),
  showing: () => traces.showings,
  isShownAgain: () => traces.isShownAgain,
  states: () => (isBlueprint() ? blueprintRun.states.value : shownRunStates.value),
});
</script>
