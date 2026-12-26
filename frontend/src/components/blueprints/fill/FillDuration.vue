<template>
  <!-- In words like its chip in the flow ("5 min"); a click opens the flow's fields beside it -->
  <FlowBlockChip
    :kind="text ? 'value' : 'default'"
    :text="text || placeholder"
    is-editable
    :is-missing="!text && isRequired"
    :aria-label="`${ingredient.name}: ${text || placeholder}`"
    :aria-expanded="anchor !== null"
    :data-fill-input="ingredient.key"
    data-fill-duration
    @open="toggle"
  />
  <ChipEditorPopover
    v-if="anchor"
    :edit="edit"
    :anchor="anchor"
    :is-technical-details-visible="false"
    :used-ids="[]"
    :area-id="null"
    @apply="apply"
    @close="anchor = null"
  />
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import ChipEditorPopover from "@/components/flow/ChipEditorPopover.vue";
import FlowBlockChip from "@/components/flow/FlowBlockChip.vue";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { ChipEdit, ValueEditor } from "@/types/editor";

/**
 * A duration in a tile (0.17.3, Fund 76, owner 21.12.: „damit der user gar nicht erst rätseln
 * muss“): no "h:mm:ss" to type, the fields of the flow's chip editor instead, one per part. They
 * do not fit beside a tile's name, so the tile shows the duration in words like the chip in the
 * flow, and a click opens the same window as there (no new pattern). Looking never changes a
 * value: "Übernehmen" without a change sends nothing, and a change keeps the form the value had
 * ("00:05" stays text, seconds stay a number; `joinDuration`).
 */
const props = defineProps<{
  ingredient: Ingredient;
  /** The value given; undefined: none (HA takes the default). */
  value: unknown;
  /** The fields as the flow has them for this selector (sign, days, milliseconds). */
  editor: Extract<ValueEditor, { type: "duration" }>;
  /** The duration in words; "" for none. */
  text: string;
  /** What the chip says without a value. */
  placeholder: string;
  isGiven: boolean;
  isRequired: boolean;
}>();

const emit = defineEmits<{
  /** undefined: take the value away. */
  update: [value: unknown];
}>();

/** The chip the window hangs at, while it is open. */
const anchor = ref<HTMLElement | null>(null);

const edit = computed((): ChipEdit => ({
  path: [],
  title: props.ingredient.name,
  editor: props.editor,
  value: props.isGiven ? props.value : undefined,
  // Without a value the fields start with the default, and an untouched window leaves it unset
  fallback: props.ingredient.default,
  isRemovable: props.isGiven && !props.isRequired,
}));

/** The chip opens the window, and closes it again like a chip in the flow. */
function toggle(event: MouseEvent): void {
  anchor.value = anchor.value ? null : (event.currentTarget as HTMLElement);
}

function apply(next: unknown): void {
  anchor.value = null;
  emit("update", next);
}
</script>
