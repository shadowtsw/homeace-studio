<template>
  <template v-for="(chip, index) in chips" :key="index">
    <!-- A place of a blueprint ingredient (0.17): named by it, a click marks it -->
    <button
      v-if="chip.input && marks"
      type="button"
      class="flow-block__place"
      :class="placeClass(chip.input)"
      :data-input="chip.input"
      :data-ctx="marks.isAuthoring ? `place:in:${chip.input}` : undefined"
      @pointerdown="(event: PointerEvent) => marks?.pressPlace?.(event, `in:${chip.input}`)"
      @click="marks.pick({ key: chip.input, blockId: block.id })"
    >
      <span v-if="chip.label" class="flow-block__place-label">{{ chip.label }}</span>
      {{ marks.valueText?.(chip.input) ?? chip.text }}
    </button>
    <!-- A formula: the ingredients it reads, its text on demand -->
    <span v-else-if="chip.formula && marks" class="flow-block__formula">
      <span v-if="chip.label" class="flow-block__place-label">{{ chip.label }}</span>
      <span class="flow-block__formula-word">{{ t("blueprints.flow.formula") }}</span>
      <button
        v-for="key in chip.formula"
        :key="key"
        type="button"
        class="flow-block__place"
        :class="placeClass(key)"
        :data-input="key"
        :data-ctx="marks.isAuthoring ? `place:in:${key}` : undefined"
        @click="marks.pick({ key, blockId: block.id })"
      >
        {{ marks.nameOf(key) }}
      </button>
      <button
        type="button"
        class="flow-block__formula-toggle"
        :aria-expanded="openFormulas.has(index)"
        @click="toggleFormula(index)"
      >
        {{ t("blueprints.flow.formulaText") }}
      </button>
      <button
        v-if="isChipEditable(chip)"
        type="button"
        class="flow-block__formula-toggle"
        data-formula-change
        @click="(event) => openChip({ chip, event })"
      >
        {{ t("blueprints.flow.formulaChange") }}
      </button>
      <code v-if="openFormulas.has(index)" class="flow-block__formula-text">{{ chip.text }}</code>
    </span>
    <!-- A fixed value of an own blueprint (0.17): it can be dragged into the recipe -->
    <span
      v-else-if="fixedOf(chip)"
      class="flow-block__fixed"
      :class="{ 'flow-place--marked': marks?.markedFixed?.value === fixedOf(chip) }"
      :data-ctx="`place:fx:${fixedOf(chip)}`"
      :data-fixed="fixedOf(chip)"
      @pointerdown="(event: PointerEvent) => marks?.pressPlace?.(event, `fx:${fixedOf(chip)}`)"
    >
      <FlowBlockChip
        :class="{ 'flow-block-chip--unfit': chip.optionGap }"
        :kind="chip.kind"
        :text="chip.text"
        :items="chip.items"
        :same-name-id="chip.sameNameId"
        :item-ids="chip.itemIds"
        :label="chip.label"
        :is-editable="isChipEditable(chip)"
        :is-missing="chip.isMissing || marks?.isFixedMissing?.(fixedOf(chip) ?? '')"
        :is-gone="chip.isGone"
        :is-cut="chip.isCut"
        :path="pathOf(chip)"
        @open="(event) => openChip({ chip, event })"
      />
    </span>
    <FlowBlockChip
      v-else
      :class="{ 'flow-block-chip--unfit': chip.optionGap }"
      :kind="chip.kind"
      :text="chip.text"
      :items="chip.items"
      :same-name-id="chip.sameNameId"
      :item-ids="chip.itemIds"
      :label="chip.label"
      :is-editable="isChipEditable(chip)"
      :is-missing="chip.isMissing"
      :is-gone="chip.isGone"
      :is-cut="chip.isCut"
      :path="pathOf(chip)"
      :formula-look="chip.formulaLook"
      @open="(event) => openChip({ chip, event })"
    />
  </template>
</template>

<script setup lang="ts">
import { inject, ref } from "vue";
import { useI18n } from "vue-i18n";

import { RECIPE_MARKS } from "@/composables/blueprints/recipeMarks";
import { useBlockChips } from "@/composables/flow/useBlockChips";
import type { BlockChip, DisplayBlock } from "@/types/editor";

import FlowBlockChip from "./FlowBlockChip.vue";

const props = defineProps<{
  block: DisplayBlock;
  /** The chips to show; none while the block is folded. */
  chips: BlockChip[];
}>();

const { t } = useI18n();
const marks = inject(RECIPE_MARKS, null);
const { placeClass, pathOf, isChipEditable, fixedOf, openChip } = useBlockChips(() => props.block);

/** Formulas whose text is open, by chip index. */
const openFormulas = ref<ReadonlySet<number>>(new Set());

function toggleFormula(index: number): void {
  const next = new Set(openFormulas.value);
  if (!next.delete(index)) next.add(index);
  openFormulas.value = next;
}
</script>

<style scoped>
/* Blueprint places (0.17 scene A2): dashed until filled, the marked ingredient in the accent */
.flow-block__place {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  max-width: 100%;
  padding: 1px 8px;
  border: 1.5px dashed var(--line-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: inherit;
  font: inherit;
  font-size: var(--font-size-13-5);
  font-weight: 600;
  cursor: pointer;
}

.flow-block__place:hover {
  background: var(--hover);
}

.flow-block__place.flow-place--filled {
  border-style: solid;
  border-color: var(--line);
  background: var(--sunken);
}

.flow-block__place.flow-place--open {
  border-color: var(--warn);
}

.flow-block__place.flow-place--marked,
.flow-block__place.flow-place--marked:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.flow-block__place-label {
  color: var(--muted);
  font-weight: 500;
}

.flow-block__formula {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
}

.flow-block__formula-word {
  color: var(--muted);
  font-style: italic;
  font-weight: 600;
}

.flow-block__formula-toggle {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: var(--font-size-12-5);
  text-decoration: underline;
  cursor: pointer;
}

.flow-block__formula-text {
  flex: 0 0 100%;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  background: var(--sunken);
  font-family: var(--font-mono);
  font-size: var(--font-size-12);
  white-space: pre-wrap;
}

/* A fixed value of an own blueprint: marked with its tile (0.17), grabbed to drag it */
.flow-block__fixed {
  display: inline-flex;
  border-radius: 8px;
}

.flow-block__fixed.flow-place--marked {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

/* A value its target has no option for: the frame of the warning; why, says the line below */
:deep(.flow-block-chip.flow-block-chip--unfit) {
  box-shadow: inset 0 0 0 1.5px var(--warn);
}
</style>
