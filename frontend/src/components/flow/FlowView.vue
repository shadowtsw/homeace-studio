<template>
  <!-- Plain entities from the list can be dropped on the sections and their branches, and the
       flow's own blocks moved between them (0.17.0, Fund 14). -->
  <div v-drop-zone="drops.zone" class="flow-view">
    <!-- Loading: a thin bar at the top (styles/busy.css) next to the text -->
    <div v-if="isLoading" class="busy-bar" aria-hidden="true" />
    <p v-if="isLoading" class="flow-view__state">{{ t("flow.loading") }}</p>
    <p v-else-if="isGone" class="flow-view__state">{{ t("flow.gone") }}</p>
    <p v-else-if="hasError" class="flow-view__state flow-view__state--error">
      {{ errorText ?? t("flow.failed") }}
    </p>

    <template v-else-if="flow">
      <p v-if="!isEditable && !isRecipe" class="flow-view__banner">
        <span class="mdi mdi-lock-outline" />
        {{ readOnlyNote }}
      </p>

      <!-- A blueprint keeps the mode in its file: changed in an own one, else only shown -->
      <div class="flow-view__bar">
        <span class="flow-view__bar-label">{{ t(`flow.mode.${kind}`) }}</span>
        <SegmentedControl
          :model-value="ownMode ?? flow.mode"
          :options="modeOptions"
          :label="t(`flow.mode.${kind}`)"
          @update:model-value="(mode) => sendChange({ type: 'set', path: MODE_PATH, value: mode })"
        />
        <small v-if="isRecipe && !isEditable" class="flow-view__bar-note" data-mode-note>
          <span class="mdi mdi-lock-outline" />{{
            ownMode ? t(`flow.mode.ownValue.${kind}`) : t("flow.mode.byBlueprint")
          }}
        </small>
      </div>

      <section
        v-for="section in sections"
        :key="section.key"
        class="flow-view__section"
        :class="[`flow-view__section--${section.key}`, dropClass(dropSigns[section.key])]"
        :data-drop-section="section.add.section"
      >
        <div class="flow-view__head">
          <span class="flow-view__keyword">{{ section.title }}</span>
          <small>{{ section.hint }}</small>
          <!-- Steps aside while the chip at the pointer says the same -->
          <span
            v-if="dropSigns[section.key] && drops.chipSection.value !== section.add.section"
            class="flow-view__drop-sign"
            :class="{ 'flow-view__drop-sign--no': !dropSigns[section.key]?.isOk }"
          >
            <span
              class="mdi"
              :class="dropSigns[section.key]?.isOk ? 'mdi-plus-circle-outline' : 'mdi-cancel'"
            />{{ dropSigns[section.key]?.text }}
          </span>
        </div>
        <div
          class="flow-view__blocks"
          :class="{ 'flow-view__blocks--drop': drops.hoverKey.value === dropKey(section.add) }"
          :data-drop-key="dropKey(section.add)"
        >
          <FlowBlock
            v-for="block in section.blocks"
            :key="block.id"
            :block="block"
            :is-technical-details-visible="isTechnicalDetailsVisible"
          />
          <p v-if="section.blocks.length === 0" class="flow-view__empty">{{ section.empty }}</p>
          <AddBlockButton :target="section.add" />
        </div>
      </section>
      <p v-if="isEditable" class="flow-view__note">{{ t("flow.editHint") }}</p>
    </template>

    <!-- Where a dragged block would go: a line between two blocks -->
    <Teleport to="body">
      <div
        v-if="blockDrop.line.value"
        class="flow-insert-line"
        aria-hidden="true"
        data-insert-line
        :style="{
          left: `${blockDrop.line.value.left}px`,
          top: `${blockDrop.line.value.top}px`,
          width: `${blockDrop.line.value.width}px`,
        }"
      />
    </Teleport>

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
import { computed, provide, toRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import SegmentedControl from "@/components/common/SegmentedControl.vue";
import { vDropZone } from "@/composables/dragDrop/useDragSession";
import { useFlowBlockDrop } from "@/composables/dragDrop/useFlowBlockDrop";
import { useFlowDrops } from "@/composables/dragDrop/useFlowDrops";
import { useFlowEntityDrop, type DropSign } from "@/composables/dragDrop/useFlowEntityDrop";
import { useBlockDescription } from "@/composables/flow/useBlockDescription";
import { useEventCheckLines } from "@/composables/flow/useEventCheckLines";
import { useFlowFolds } from "@/composables/flow/useFlowFolds";
import { useFlowPopover, type BlockExtras } from "@/composables/flow/useFlowPopover";
import { useFlowSections } from "@/composables/flow/useFlowSections";
import {
  FLOW_MODES,
  type ConfigPath,
  type DisplayBlock,
  type DisplayFlow,
  type EditorCatalog,
  type FlowChange,
  type FlowKind,
} from "@/types/editor";
import type { SegmentedOption } from "@/types/segmented";
import { isFixedState } from "@/utils/blueprints/ownPlaces";
import { dropKey } from "@/utils/flow/dropTargets";
import { entityIdsInFlow } from "@/utils/flow/entityIdsInFlow";
import { triggerThingsOf } from "@/utils/flow/foldState";
import type { BlockRunState } from "@/utils/runs/runStates";

import AddBlockButton from "./AddBlockButton.vue";
import ChipEditorPopover from "./ChipEditorPopover.vue";
import FlowBlock from "./FlowBlock.vue";
import {
  FLOW_EDITING,
  FLOW_EVENT_LINES,
  FLOW_FOLDS,
  FLOW_RUN_STATES,
  FLOW_TRIGGER_THINGS,
} from "./flowEditing";

const MODE_PATH: ConfigPath = ["mode"];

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
  /** A line under "Löschen" in the block menu (an own blueprint: ingredients that leave with it). */
  removeNote?: (block: DisplayBlock) => string | null;
  /** More lines of the block menu and the type picker (an own blueprint, 0.17-Fund 15). */
  blockExtras?: BlockExtras;
}>();

const emit = defineEmits<{
  /** One change to the flow. Only the draft changes, not HA. */
  change: [change: FlowChange];
}>();

const { t } = useI18n();

const readOnlyNote = computed(() => {
  if (props.blueprint) return t("flow.notEditableBlueprint", { path: props.blueprint });
  if (props.hasUnsafeNumber) return t("flow.notEditableNumber");

  return t("flow.notEditable");
});

const modeOptions = computed<SegmentedOption<string>[]>(() =>
  FLOW_MODES.map((mode) => ({
    value: mode,
    label: t(`flow.mode.${mode}`),
    isDisabled: !props.isEditable,
  })),
);

// Folded blocks (0.17.0, Fund 16): kept per entry; they follow the user's own changes
const folds = useFlowFolds({
  flowId: toRef(props, "entityId"),
  flow: toRef(props, "flow"),
  runStates: toRef(props, "runStates"),
});

/** Every change of the flow goes out here, so the folded blocks go along with it. */
function sendChange(change: FlowChange): void {
  folds.follow(change);
  emit("change", change);
}

// The description typed in a block's head (0.17.0, Fund 17): HA's alias of the block
const { describingId, startDescribing, describe, stopDescribing } = useBlockDescription({
  send: sendChange,
});

// The popover: value editors and the menus of the blocks
const {
  openEdit,
  openEditor,
  openMenu,
  openAddMenu,
  openBlockMenu,
  openTypePicker,
  closeAndEmit,
  close,
  apply,
  applyArea,
} = useFlowPopover({
  catalog: toRef(props, "catalog"),
  isTechnicalDetailsVisible: toRef(props, "isTechnicalDetailsVisible"),
  onChange: sendChange,
  removeNote: toRef(props, "removeNote"),
  onDescribe: startDescribing,
  onMoveTo: (options) => blockDrop.openMoveMenu(options),
  extras: toRef(props, "blockExtras"),
});

/** The page may open the value editor of a chip itself (an own blueprint's window: "Wert ändern"). */
defineExpose({ openEditor, openMenu, close });

// Plain entities dropped from the list, and the sections they land in
const entityDrop = useFlowEntityDrop({
  flow: toRef(props, "flow"),
  selfId: toRef(props, "entityId"),
  isEditable: toRef(props, "isEditable"),
  catalog: toRef(props, "catalog"),
  openMenu,
  // Closes the menu the choice came from, then sends the change
  emitChange: closeAndEmit,
  folds,
});
// The flow's own blocks, dragged or moved by "Verschieben nach …" (0.17.0, Fund 14)
const blockDrop = useFlowBlockDrop({
  flow: toRef(props, "flow"),
  isEditable: toRef(props, "isEditable"),
  emitChange: closeAndEmit,
  openMenu,
  folds,
  sectionTitle: (section) =>
    sections.value.find((item) => item.add.section === section)?.title ?? section,
});
const drops = useFlowDrops({ entityDrop, blockDrop });
const { sections, dropSigns } = useFlowSections({
  flow: toRef(props, "flow"),
  kind: toRef(props, "kind"),
  signFor: drops.signFor,
});

/** Fitting sections light up, the others step back, unless a list inside takes the entity. */
function dropClass(sign: DropSign | null | undefined): string {
  if (!sign) return "";
  if (sign.isInside) return "flow-view__section--drop-inside";

  return sign.isOk ? "flow-view__section--drop-ok" : "flow-view__section--drop-no";
}

/** Every entity the flow names, for the picker's suggestions. */
const usedEntityIds = computed(() => (props.flow ? entityIdsInFlow(props.flow) : []));

// What nested blocks need from here
provide(
  FLOW_RUN_STATES,
  computed(() => props.runStates ?? null),
);
provide(FLOW_EDITING, {
  isEditable: toRef(props, "isEditable"),
  openEditor,
  openAddMenu,
  openBlockMenu,
  openTypePicker,
  dropHoverKey: drops.hoverKey,
  dropOpenKeys: drops.openKeys,
  pressBlock: blockDrop.press,
  liftedId: blockDrop.liftedId,
  describingId,
  describe,
  stopDescribing,
});
provide(FLOW_FOLDS, folds);
provide(FLOW_EVENT_LINES, useEventCheckLines({ flow: toRef(props, "flow") }));
provide(
  FLOW_TRIGGER_THINGS,
  computed(() => triggerThingsOf(props.flow?.triggers ?? [])),
);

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
  position: relative;
}

.flow-view__state {
  color: var(--muted);
}

.flow-view__state--error {
  color: var(--err);
}

.flow-view__banner {
  display: flex;
  gap: 8px;
  margin: 0 0 16px;
  padding: 10px 12px;
  border: 1px dashed var(--line-strong);
  border-radius: 10px;
  background: var(--surface);
  color: var(--muted);
  font-size: 13px;
}

.flow-view__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 22px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
}

.flow-view__bar-label {
  color: var(--muted);
  font-size: 12.5px;
}

.flow-view__bar-note {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--muted);
  font-size: 12.5px;
}

.flow-view__section {
  --section-color: var(--flow-then);
  --section-on: var(--on-flow-then);
  --section-soft: var(--flow-then-soft);

  position: relative;
  padding: 0 0 24px 30px;
}

.flow-view__section--when {
  --section-color: var(--flow-when);
  --section-on: var(--on-flow-when);
  --section-soft: var(--flow-when-soft);
}

.flow-view__section--if {
  --section-color: var(--flow-if);
  --section-on: var(--on-flow-if);
  --section-soft: var(--flow-if-soft);
}

/* While an entity is dragged: fitting sections light up, the others step back. */
.flow-view__section--drop-ok > .flow-view__blocks {
  outline: 2px dashed var(--section-color);
  outline-offset: 6px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--section-soft) 60%, transparent);
}

.flow-view__section--drop-ok > .flow-view__blocks--drop {
  outline-style: solid;
  background: var(--section-soft);
}

.flow-view__section--drop-no > .flow-view__blocks {
  opacity: 0.35;
}

/* The sign floats: showing or removing it never moves the blocks under the pointer. */
.flow-view__drop-sign {
  position: absolute;
  top: -3px;
  right: 0;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: calc(100% - 150px);
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--section-color);
  color: var(--section-on);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}

.flow-view__drop-sign--no {
  background: var(--sunken);
  color: var(--muted);
  font-weight: 500;
}

/* The spine on the left that ties the sections together. */
.flow-view__section::before {
  content: "";
  position: absolute;
  top: 30px;
  bottom: 4px;
  left: 11px;
  width: 2px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--section-color) 38%, transparent);
}

.flow-view__head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin: 0 0 10px -30px;
}

.flow-view__keyword {
  padding: 6px 10px;
  border-radius: 7px;
  background: var(--section-color);
  color: var(--section-on);
  font: 700 12.5px/1 var(--font-display);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.flow-view__head small {
  color: var(--muted);
  font-size: 13px;
}

.flow-view__blocks {
  display: grid;
  gap: 8px;
}

.flow-view__empty,
.flow-view__note {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}

.flow-view__note {
  color: var(--faint);
}

@media (max-width: 820px) {
  .flow-view__section {
    padding-left: 22px;
  }

  .flow-view__head {
    margin-left: -22px;
  }

  .flow-view__section::before {
    left: 8px;
  }
}
</style>
