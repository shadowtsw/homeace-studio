<template>
  <FlowBlockSlot
    v-if="block.slot && marks"
    :block="block"
    :is-technical-details-visible="isTechnicalDetailsVisible"
  />
  <div
    v-else
    class="flow-block flow-stack"
    :data-block-id="block.id"
    :class="[
      {
        'flow-block--disabled': block.isDisabled,
        'flow-block--unknown': block.isUnknown,
        'flow-block--place-now': marks?.currentBlock.value === block.id,
        'flow-block--folded': isFolded,
        'flow-block--lifted': isLifted,
      },
      runState ? `flow-block--run-${runStatusTone(runState.status)}` : '',
    ]"
  >
    <!-- The head grabs the block (0.17.0, Fund 14); a value chip that drags itself goes first -->
    <div
      class="flow-block__head"
      :class="{
        'flow-block__head--dwell': folds?.dwellId.value === block.id,
        'flow-block__head--grab': canGrab,
      }"
      :data-folded-block="isFolded ? block.id : undefined"
      @pointerdown="pressHead"
    >
      <!-- Blocks with branches fold to one line (0.17.0, Fund 16), like the groups of the list -->
      <button
        v-if="isFoldable"
        type="button"
        class="icon-btn flow-block__fold"
        :aria-expanded="!isFolded"
        :aria-label="foldLabel"
        :title="foldLabel"
        data-fold-toggle
        @click="folds?.toggle(block.id)"
      >
        <span class="mdi" :class="isFolded ? 'mdi-chevron-right' : 'mdi-chevron-down'" />
      </button>
      <span class="flow-block__icon"><span class="mdi" :class="block.icon" /></span>
      <div class="flow-block__sentence">
        <span class="flow-block__title">{{
          isScriptStart ? t("flow.scriptStart.title") : block.title
        }}</span>
        <span
          v-if="isScriptStart"
          class="mdi mdi-information-outline flow-block__info"
          role="img"
          :title="t('flow.scriptStart.hint')"
          :aria-label="t('flow.scriptStart.hint')"
        />
        <FlowBlockDescription
          :block="block"
          :is-describing="isDescribing"
          @length="(count) => (describedLength = count)"
        />
        <!-- Folded: one line instead of the chips; what is missing inside stays in sight -->
        <template v-if="isFolded">
          <span
            v-if="!block.description && !isDescribing"
            class="flow-block__sep"
            aria-hidden="true"
            >·</span
          >
          <span
            v-if="summaryText"
            class="flow-block__summary"
            :title="summaryText"
            data-fold-summary
            >{{ summaryText }}</span
          >
          <FlowFoldMarks :block="block" />
        </template>
        <FlowBlockChips :block="block" :chips="shownChips" />
        <FlowBlockChip
          v-if="editing?.isEditable.value && block.addable.length > 0 && !isFolded"
          kind="add"
          icon="mdi-plus"
          :text="t('flow.edit.add')"
          @open="openAdd"
        />
        <span v-if="block.isDisabled" class="flow-block__tag">{{ t("flow.disabled") }}</span>
        <FlowBlockQuietLine
          v-if="!isFolded"
          :block="block"
          :is-editable="Boolean(editing?.isEditable.value)"
          @open="(chip, event) => openChip({ chip, event })"
        />
      </div>
      <FlowBlockButtons v-if="editing?.isEditable.value" :block="block" @menu="openMenu" />
    </div>

    <FlowBlockRunNote v-if="runState" :run-state="runState" />

    <p v-if="isDescribing && describedLength > DESCRIPTION_MAX_LENGTH" class="flow-block__over">
      {{ t("flow.block.describeTooLong", { max: DESCRIPTION_MAX_LENGTH, count: describedLength }) }}
    </p>

    <FlowBlockHints
      :block="block"
      :is-editable="Boolean(editing?.isEditable.value)"
      :is-technical-details-visible="isTechnicalDetailsVisible"
    />

    <FlowBlockBranches
      v-if="!isFolded"
      :block="block"
      :is-technical-details-visible="isTechnicalDetailsVisible"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref } from "vue";
import { useI18n } from "vue-i18n";

import { RECIPE_MARKS } from "@/composables/blueprints/recipeMarks";
import { FLOW_EDITING, FLOW_RUN_STATES } from "@/composables/flow/flowEditing";
import { useBlockChips } from "@/composables/flow/useBlockChips";
import { useBlockFold } from "@/composables/flow/useBlockFold";
import { runStatusTone } from "@/composables/texts/useRunTexts";
import { DESCRIPTION_MAX_LENGTH } from "@/core/flow/descriptions";
import type { DisplayBlock } from "@/types/editor";
import { isScriptStartBlock } from "@/utils/flow/scriptStart";

import FlowBlockBranches from "./FlowBlockBranches.vue";
import FlowBlockButtons from "./FlowBlockButtons.vue";
import FlowBlockChip from "./FlowBlockChip.vue";
import FlowBlockChips from "./FlowBlockChips.vue";
import FlowBlockDescription from "./FlowBlockDescription.vue";
import FlowBlockHints from "./FlowBlockHints.vue";
import FlowBlockQuietLine from "./FlowBlockQuietLine.vue";
import FlowBlockRunNote from "./FlowBlockRunNote.vue";
import FlowBlockSlot from "./FlowBlockSlot.vue";
import FlowFoldMarks from "./FlowFoldMarks.vue";

const props = defineProps<{
  block: DisplayBlock;
  isTechnicalDetailsVisible: boolean;
}>();

const { t } = useI18n();

/** HA names script.turn_on "Einschalten", but it runs the script, only without waiting for it. */
const isScriptStart = computed(() => isScriptStartBlock(props.block.raw));

/** Provided by FlowView; missing only when a block is rendered on its own. */
const editing = inject(FLOW_EDITING, null);

/** Provided by a blueprint page (0.17): places of ingredients show and mark them. */
const marks = inject(RECIPE_MARKS, null);

/** Set while a run is shown on the flow: what this block did in it. */
const runStates = inject(FLOW_RUN_STATES, null);
const runState = computed(() => runStates?.value?.get(props.block.id) ?? null);

// #region Folding (0.17.0, Fund 16) and the description (Fund 17)
const { folds, isFoldable, isFolded, foldLabel, shownChips, summaryText } = useBlockFold(
  () => props.block,
);
const isDescribing = computed(() => editing?.describingId.value === props.block.id);
/** The length of the typed description, for the line that says it is too long. */
const describedLength = ref(0);
// #endregion Folding (0.17.0, Fund 16) and the description (Fund 17)

const { openChip } = useBlockChips(() => props.block);

function openAdd(event: MouseEvent): void {
  editing?.openAddMenu({ fields: props.block.addable, anchor: event.currentTarget as HTMLElement });
}

// #region Dragging the block (0.17.0, Fund 14): at its head, not while its description is typed
const canGrab = computed(
  () => Boolean(editing?.isEditable.value && editing.pressBlock) && !isDescribing.value,
);
const isLifted = computed(() => editing?.liftedId?.value === props.block.id);

function pressHead(event: PointerEvent): void {
  if (!canGrab.value) return;
  editing?.pressBlock?.({ event, block: props.block });
}
// #endregion Dragging the block (0.17.0, Fund 14): at its head, not while its description is typed

function openMenu(event: MouseEvent): void {
  editing?.openBlockMenu({ block: props.block, anchor: event.currentTarget as HTMLElement });
}
</script>

<style scoped>
.flow-block {
  gap: 6px;
  padding: 9px 12px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--surface);
  /* A long word breaks instead of making every block of its list wider (Fund 49) */
  overflow-wrap: anywhere;
}

/* A run shown on the flow: the border says how the block did, a line below says what it did. */
.flow-block--run-ok {
  border-color: color-mix(in srgb, var(--ok) 55%, var(--line));
}

.flow-block--run-warn {
  border-color: color-mix(in srgb, var(--warn) 60%, var(--line));
}

.flow-block--run-err {
  border-color: var(--err);
  box-shadow: 0 0 0 1px var(--err);
}

.flow-block--run-run {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}

.flow-block--run-none > .flow-block__head {
  opacity: 0.55;
}

.flow-block--disabled {
  border-style: dashed;
  background: var(--surface-2);
}

.flow-block--disabled .flow-block__sentence {
  opacity: 0.55;
}

.flow-block--unknown {
  border-style: dashed;
  border-color: var(--warn);
}

/* The container tells the chips how much room the block has (FlowBlockChip) */
.flow-block__head {
  container: flow-head / inline-size;
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.flow-block__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  margin-top: 1px;
  border-radius: var(--radius-sm);
  background: var(--section-soft);
  color: var(--section-color);
  font-size: var(--font-size-17);
}

.flow-block__sentence {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  line-height: 1.4;
}

.flow-block__title {
  font-weight: 600;
}

/* Folding (0.17.0, Fund 16): the arrow before the icon, like the groups of the list */
.flow-block__fold {
  flex: none;
  width: 28px;
  height: 28px;
  margin: 1px -6px 0 -6px;
  font-size: var(--font-size-18);
}

/* Folded: one line; only where the marks leave the summary less than this do they go below */
.flow-block__summary {
  flex: 1 1 120px;
  max-width: max-content;
  min-width: 0;
  overflow: hidden;
  color: var(--muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Grabbed at the head (Fund 14); chips and buttons keep their own pointer */
.flow-block__head--grab {
  cursor: grab;
}

/* The block being dragged stays pale at its place, like a row of the list */
.flow-block--lifted {
  opacity: 0.4;
}

/* A drag rests on a folded block: it opens in a moment (F2) */
.flow-block__head--dwell {
  border-radius: 8px;
  outline: 2px dotted var(--accent);
  outline-offset: 4px;
}

.flow-block__sentence :deep(.flow-block__sep) {
  color: var(--faint);
}

.flow-block__over {
  margin: 0;
  color: var(--warn);
  font-size: var(--font-size-12-5);
}

.flow-block__info {
  color: var(--muted);
  cursor: help;
}

.flow-block__tag {
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--sunken);
  color: var(--muted);
  font-size: var(--font-size-11);
  font-weight: 700;
}

/* The current place of the marked ingredient ("2 von 5 Stellen") */
.flow-block--place-now {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
</style>
