<template>
  <!-- Plain entities from the list can be dropped on the sections and their branches, and the
       flow's own blocks moved between them (0.17.0, Fund 14). Its width decides which buttons
       every block shows (a CSS container, FlowBlockButtons). -->
  <div v-drop-zone="drops.zone" class="flow-view" :data-flow-id="entityId">
    <!-- Loading: a thin bar at the top (styles/busy.css) next to the text -->
    <div v-if="isLoading" class="busy-bar" aria-hidden="true" />
    <p v-if="isLoading" class="flow-view__state">{{ t("flow.loading") }}</p>
    <p v-else-if="isGone" class="flow-view__state">{{ goneText ?? t("flow.gone") }}</p>
    <p v-else-if="hasError" class="flow-view__state flow-view__state--error">
      {{ errorText ?? t("flow.failed") }}
    </p>

    <template v-else-if="flow">
      <FlowReadOnlyBanner
        v-if="!isEditable && !isRecipe"
        :blueprint="blueprint"
        :has-unsafe-number="hasUnsafeNumber"
      />

      <FlowModeBar
        :mode="flow.mode"
        :kind="kind"
        :is-editable="isEditable"
        :is-recipe="isRecipe"
        :own-mode="ownMode"
        @change="sendChange"
      />

      <FlowViewSection
        v-for="section in sections"
        :key="section.key"
        :section="section"
        :drop-sign="dropSigns[section.key]"
        :pointer-sign="
          drops.chipSection.value === section.add.section ? drops.chipSign.value : null
        "
        :is-drop-here="drops.hoverKey.value === dropKey(section.add)"
        :is-technical-details-visible="isTechnicalDetailsVisible"
      />
      <p v-if="isEditable" class="flow-view__note">{{ t("flow.editHint") }}</p>
    </template>

    <!-- Where a dragged block would go: a line between two blocks -->
    <FlowInsertLine :line="blockDrop.line.value" />

    <ChipEditorPopover
      v-if="openEdit"
      :key="openEdit.key"
      :edit="openEdit.edit"
      :anchor="openEdit.anchor"
      :is-technical-details-visible="isTechnicalDetailsVisible"
      :used-ids="usedEntityIds"
      :area-id="areaId"
      :note="
        isRecipe && isEditable && isFixedState(openEdit.edit)
          ? t('flow.edit.stateStaysFixed')
          : null
      "
      @apply="(value, path) => apply({ value, path })"
      @apply-area="(areaPath, areaId) => applyArea({ areaPath, areaId })"
      @close="close"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, toRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { vDropZone } from "@/composables/dragDrop/useDragSession";
import { useFlowChanges } from "@/composables/flow/useFlowChanges";
import { useFlowDragging } from "@/composables/flow/useFlowDragging";
import { useFlowPopover, type BlockExtras } from "@/composables/flow/useFlowPopover";
import { provideFlowContext } from "@/composables/flow/useFlowProvides";
import type { DisplayFlow, EditorCatalog, FlowChange, FlowKind } from "@/types/editor";
import { isFixedState } from "@/utils/blueprints/ownPlaces";
import { dropKey } from "@/utils/flow/dropTargets";
import { entityIdsInFlow } from "@/utils/flow/entityIdsInFlow";
import type { BlockRunState } from "@/utils/runs/runStates";

import ChipEditorPopover from "./ChipEditorPopover.vue";
import FlowInsertLine from "./FlowInsertLine.vue";
import FlowModeBar from "./FlowModeBar.vue";
import FlowReadOnlyBanner from "./FlowReadOnlyBanner.vue";
import FlowViewSection from "./FlowViewSection.vue";

const props = defineProps<{
  /** The open entry; switching it closes an open editor. */
  entityId: string;
  flow: DisplayFlow | null;
  kind: FlowKind;
  isLoading: boolean;
  hasError: boolean;
  /** Said instead of the plain "could not be loaded" when the reason is known. */
  errorText?: string | null;
  /** HA does not have the flow any more; said kindly instead of an error. */
  isGone?: boolean;
  /** What is said instead of "gone" when HA has it and HomeAce cannot read it (Fund 116). */
  goneText?: string | null;
  isEditable: boolean;
  /** The blueprint's path when the flow is built from one; the read-only note says so. */
  blueprint?: string | null;
  /** Read-only because of a number that could only be saved rounded; the note says so. */
  hasUnsafeNumber?: boolean;
  isTechnicalDetailsVisible: boolean;
  /** Block types for adding; null until HA sent them (then only hand-made ones are offered). */
  catalog: EditorCatalog | null;
  /** The entry's area, for suggestions in the entity picker. */
  areaId: string | null;
  /** A run shown on the blocks ("Im Ablauf zeigen"); null for the plain flow. */
  runStates?: ReadonlyMap<string, BlockRunState> | null;
  /**
   * A blueprint's flow (0.17): no note that it cannot be edited here (the page says what it is).
   * The mode row stays (0.17.0 demo finding 2): changed in an own blueprint, else read-only with
   * "legt die Blueprint fest".
   */
  isRecipe?: boolean;
  /**
   * An automation from a blueprint with its own `mode` beside it (HA lets that win): the row shows
   * it, read-only, with "eigener Wert dieser Automation" instead of "legt die Blueprint fest".
   */
  ownMode?: string | null;
  /** A line under "Löschen" of a block or branch (own blueprint: ingredients that leave with it). */
  removeNote?: (part: { id: string }) => string | null;
  /** More lines of the block menu and the type picker (an own blueprint, 0.17-Fund 15). */
  blockExtras?: BlockExtras;
}>();

const emit = defineEmits<{
  /** One change to the flow. Only the draft changes, not HA. */
  change: [change: FlowChange];
}>();

const { t } = useI18n();
const flow = toRef(props, "flow");

// Folded blocks and the description typed in a block's head: every change goes out through here
const { folds, sendChange, description } = useFlowChanges({
  flowId: toRef(props, "entityId"),
  send: (change) => emit("change", change),
});
const { startDescribing, stopDescribing } = description;

// The popover: value editors and the menus of the blocks
const { openEdit, openEditor, openMenu, blockMenus, closeAndEmit, close, apply, applyArea } =
  useFlowPopover({
    catalog: toRef(props, "catalog"),
    isTechnicalDetailsVisible: toRef(props, "isTechnicalDetailsVisible"),
    onChange: sendChange,
    removeNote: toRef(props, "removeNote"),
    onDescribe: startDescribing,
    onMoveTo: (options) => blockDrop.openMoveMenu(options),
    extras: toRef(props, "blockExtras"),
    flow,
    // A recipe's flow changes only by the page (an own blueprint's draft), never from HA (Fund 69)
    flowFromHa: computed(() => (props.isRecipe ? null : props.flow)),
  });

/** The page may open the value editor of a chip itself (an own blueprint's window: "Wert ändern"). */
defineExpose({ openEditor, openMenu, close });

// Entities dropped from the list, the flow's own blocks dragged, branches, and the sections
const { drops, blockDrop, branches, sections, dropSigns } = useFlowDragging({
  flow,
  kind: toRef(props, "kind"),
  selfId: toRef(props, "entityId"),
  isEditable: toRef(props, "isEditable"),
  catalog: toRef(props, "catalog"),
  folds,
  removeNote: toRef(props, "removeNote"),
  openMenu,
  emitChange: closeAndEmit,
});

/** Every entity the flow names, for the picker's suggestions. */
const usedEntityIds = computed(() => (props.flow ? entityIdsInFlow(props.flow) : []));

// What nested blocks need from here
provideFlowContext({
  flow,
  isEditable: toRef(props, "isEditable"),
  runStates: toRef(props, "runStates"),
  folds,
  popover: { blockMenus, openMenu, closeAndEmit },
  drops,
  blockDrop,
  description,
  branches,
});

// Another entry is open: the editor would point at the old one.
watch(
  () => props.entityId,
  () => {
    close();
    stopDescribing();
  },
);
</script>

<style scoped>
.flow-view {
  container: flow / inline-size;
  position: relative;
}

.flow-view__state {
  color: var(--muted);
}

.flow-view__state--error {
  color: var(--err);
}

.flow-view__note {
  margin: 0;
  color: var(--faint);
  font-size: 13px;
}
</style>
