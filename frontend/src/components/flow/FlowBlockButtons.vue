<template>
  <span class="flow-block-buttons" @pointerenter="isNear = true" @focusin="isNear = true">
    <button
      v-for="button in buttons"
      :key="button.value"
      type="button"
      class="icon-btn flow-block-buttons__direct"
      :class="[`flow-block-buttons__${button.value}`, { 'btn--dimmed': button.isDisabled }]"
      :title="wordsOf(button)"
      :aria-label="wordsOf(button)"
      :aria-disabled="button.isDisabled"
      :data-block-button="button.value"
      @click="pick(button)"
    >
      <span class="mdi" :class="button.icon" />
    </button>
    <button
      type="button"
      class="icon-btn flow-block__menu"
      :aria-label="t('flow.block.menuLabel')"
      :title="t('flow.block.menuLabel')"
      @click="(event: MouseEvent) => emit('menu', event)"
    >
      <span class="mdi mdi-dots-vertical" />
    </button>
  </span>
</template>

<script setup lang="ts">
import { computed, inject, ref } from "vue";
import { useI18n } from "vue-i18n";

import { FLOW_EDITING } from "@/composables/flow/flowEditing";
import type { ChoiceOption, DisplayBlock } from "@/types/editor";

/**
 * The buttons at the right of a block's row (0.17.1): copy, trash and ⋮, like the rows of the
 * navigation. Copy and trash are the lines of the ⋮ (`useBlockMenu`): what is missing or grey there
 * is missing or grey here. Below 800 px of the whole flow copy stays in the ⋮, on touch both do.
 */
const props = defineProps<{ block: DisplayBlock }>();
const emit = defineEmits<{ menu: [event: MouseEvent] }>();

const { t } = useI18n();
const editing = inject(FLOW_EDITING, null);

/**
 * The pointer or the focus was here: only then is it worked out what goes along with the block (an
 * own blueprint looks through the whole recipe for it).
 */
const isNear = ref(false);
const buttons = computed(
  () => editing?.blockButtons.optionsOf(props.block, { hasNote: isNear.value }) ?? [],
);

/** "Löschen. Damit fällt auch „Lampe“ weg.": said before the click, as in the ⋮. */
const wordsOf = ({ label, sub }: ChoiceOption): string => [label, sub].filter(Boolean).join(". ");

function pick({ value, isDisabled }: ChoiceOption): void {
  if (!isDisabled) editing?.blockButtons.pick({ block: props.block, value });
}
</script>

<style scoped>
.flow-block-buttons {
  display: flex;
  flex: none;
  margin: -2px -6px 0 0;
}

/* They show on hover of the block, always on touch (then only the ⋮) */
.flow-block-buttons > .icon-btn {
  flex: none;
  width: 28px;
  height: 28px;
  font-size: var(--font-size-18);
  opacity: 0;
}

/* Out of sight it takes no tap: a finger on a hybrid device would delete unseen */
.flow-block-buttons__direct {
  pointer-events: none;
}

.flow-block:hover > .flow-block__head > .flow-block-buttons > .icon-btn,
.flow-block--slot-own:hover > .flow-block-buttons > .icon-btn,
.flow-block-buttons:has(:focus-visible) > .icon-btn {
  opacity: 1;
  pointer-events: auto;
}

.flow-block-buttons__remove:hover {
  color: var(--err);
}

/* One rule for the whole flow, not per row (owner 19.12.): measured, two buttons cost no line then */
.flow-block-buttons__duplicate {
  display: none;
}

@container flow (min-width: 800px) {
  .flow-block-buttons__duplicate {
    display: inline-grid;
  }
}

@media (hover: none) {
  .flow-block-buttons > .flow-block-buttons__direct {
    display: none;
  }

  .flow-block-buttons > .flow-block__menu {
    opacity: 1;
  }
}
</style>
