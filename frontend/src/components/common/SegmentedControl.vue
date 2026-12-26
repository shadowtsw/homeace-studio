<template>
  <div
    class="segmented"
    :class="{ 'segmented--fill': isFill }"
    role="radiogroup"
    aria-orientation="horizontal"
    :aria-label="label"
    @keydown.left="step($event, -1)"
    @keydown.right="step($event, 1)"
  >
    <button
      v-for="option in options"
      :key="String(option.value)"
      type="button"
      role="radio"
      class="segmented__item"
      :class="[{ 'is-on': option.value === model }, option.class]"
      :aria-checked="option.value === model"
      :disabled="option.isDisabled"
      :title="option.title"
      data-segmented-item
      @click="model = option.value"
    >
      <span v-if="option.icon" class="mdi" :class="option.icon" />
      <slot name="item" :option="option">{{ option.label }}</slot>
      <span v-if="option.count !== undefined" class="segmented__count">{{ option.count }}</span>
    </button>
  </div>
</template>

<script setup lang="ts" generic="T extends string | number | boolean">
import { nextTick } from "vue";

import type { SegmentedOption } from "@/types/segmented";

/**
 * "One of a few" in the look every toggle of the app shares (owner 28.11.): Ordner | Bereiche,
 * Hell | Dunkel | System, the battery filters, the flow's run mode and so on.
 */
const props = defineProps<{
  options: SegmentedOption<T>[];
  /** Read out for the whole group. */
  label: string;
  /** Items share the width evenly. */
  isFill?: boolean;
}>();

const model = defineModel<T>({ required: true });

/**
 * ← → pick the choice before or after (round, past disabled ones) and the focus follows, as the role
 * promises; ↑ ↓ stay the list's, the group says it is horizontal (Session 144 Punkt 4, owner 22.12.).
 */
function step(event: KeyboardEvent, by: 1 | -1): void {
  const enabled = props.options.filter((option) => !option.isDisabled);
  if (enabled.length === 0) return;
  const index = enabled.findIndex((option) => option.value === model.value);
  const next = enabled[(index + by + enabled.length) % enabled.length];
  if (!next) return;

  event.preventDefault();
  model.value = next.value;
  const group = event.currentTarget as HTMLElement;
  const at = props.options.indexOf(next);
  void nextTick(() => group.querySelectorAll<HTMLElement>("[data-segmented-item]")[at]?.focus());
}
</script>
