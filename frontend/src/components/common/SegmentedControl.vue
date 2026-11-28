<template>
  <div
    class="segmented"
    :class="{ 'segmented--fill': isFill }"
    role="radiogroup"
    :aria-label="label"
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
      @click="model = option.value"
    >
      <span v-if="option.icon" class="mdi" :class="option.icon" />
      <slot name="item" :option="option">{{ option.label }}</slot>
      <span v-if="option.count !== undefined" class="segmented__count">{{ option.count }}</span>
    </button>
  </div>
</template>

<script setup lang="ts" generic="T extends string | number | boolean">
import type { SegmentedOption } from "@/types/segmented";

/**
 * "One of a few" in the look every toggle of the app shares (owner 28.11.): Ordner | Bereiche,
 * Hell | Dunkel | System, the battery filters, the flow's run mode and so on.
 */
defineProps<{
  options: SegmentedOption<T>[];
  /** Read out for the whole group. */
  label: string;
  /** Items share the width evenly. */
  isFill?: boolean;
}>();

const model = defineModel<T>({ required: true });
</script>
