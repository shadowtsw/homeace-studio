<template>
  <section
    class="flow-view__section"
    :class="[`flow-view__section--${section.key}`, dropClass(dropSign)]"
    :data-drop-section="section.add.section"
  >
    <div class="flow-view__head">
      <span class="flow-view__keyword">{{ section.title }}</span>
      <small>{{ section.hint }}</small>
      <!-- Only the section under the pointer shows a sign: the words and colour of the card at the pointer -->
      <span
        v-if="pointerSign"
        class="flow-view__drop-sign"
        :class="{ 'flow-view__drop-sign--no': !pointerSign.isOk }"
      >
        <span class="mdi" :class="pointerSign.isOk ? 'mdi-plus-circle-outline' : 'mdi-cancel'" />{{
          pointerSign.text
        }}
      </span>
    </div>
    <div
      class="flow-view__blocks flow-stack"
      :class="{ 'flow-view__blocks--drop': isDropHere }"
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
</template>

<script setup lang="ts">
import type { DropSign } from "@/composables/dragDrop/useFlowEntityDrop";
import { dropClass } from "@/composables/flow/flowEditing";
import type { FlowSection } from "@/composables/flow/useFlowSections";
import { dropKey } from "@/utils/flow/dropTargets";

import AddBlockButton from "./AddBlockButton.vue";
import FlowBlock from "./FlowBlock.vue";

/** One section of a flow ("Wenn", "Und nur wenn", "Dann" or a script's sequence) with its blocks. */
defineProps<{
  section: FlowSection;
  /** The look of the section while something is dragged over the flow; null otherwise. */
  dropSign: DropSign | null | undefined;
  /** The card at the pointer when the pointer is over this section (its words and colour); else null. */
  pointerSign: DropSign | null;
  /** The list a dragged entity or block would land in is this one. */
  isDropHere: boolean;
  isTechnicalDetailsVisible: boolean;
}>();
</script>

<style scoped>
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

/* While an entity is dragged: fitting sections light up finely dashed, the one under the pointer gets
   frame, tint and shadow (shared numbers in styles/dropTarget.css), the others step back. */
.flow-view__section--drop-ok > .flow-view__blocks {
  outline: 1px dashed color-mix(in srgb, var(--section-color) var(--drop-fit-share), transparent);
  outline-offset: 6px;
  border-radius: 12px;
}

.flow-view__section--drop-ok > .flow-view__blocks--drop {
  outline: 2px solid var(--section-color);
  background: color-mix(in srgb, var(--section-color) var(--drop-here-tint), transparent);
  box-shadow: var(--drop-here-shadow);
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
  font-size: var(--font-size-12);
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
  border-radius: var(--radius-sm);
  background: var(--section-color);
  color: var(--section-on);
  font: 700 var(--font-size-12-5)/1 var(--font-display);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.flow-view__head small {
  color: var(--muted);
  font-size: var(--font-size-13);
}

.flow-view__blocks {
  gap: 8px;
}

.flow-view__empty {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-13);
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
