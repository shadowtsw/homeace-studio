<template>
  <!-- A duration in words like its chip in the flow ("5 min") -->
  <FlowBlockChip
    v-if="editor.type === 'duration'"
    :kind="text ? 'value' : 'default'"
    :text="text || placeholder"
    is-editable
    :is-missing="isMissing"
    :aria-label="label"
    :aria-expanded="anchor !== null"
    :data-fill-input="ingredient.key"
    data-fill-duration
    @open="toggle"
  />
  <!-- A text over several lines, a formula: one line of it, so the tile keeps its size -->
  <FillValueButton
    v-else
    :icon="isFormula ? 'mdi-function-variant' : 'mdi-text-long'"
    :is-code="isFormula && text !== ''"
    :is-default="!isGiven"
    :is-missing="isMissing"
    :title="text || undefined"
    :aria-label="label"
    :aria-expanded="anchor !== null"
    :data-fill-input="ingredient.key"
    data-fill-long-text
    @click="toggle"
  >
    {{ text || placeholder }}
  </FillValueButton>
  <ChipEditorPopover
    v-if="anchor"
    :edit="edit"
    :anchor="anchor"
    :is-technical-details-visible="settings.isTechnicalDetailsVisible"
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
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { ChipEdit, ValueEditor } from "@/types/editor";
import { formulaUseOf } from "@/utils/blueprints/formulaUse";

import FillValueButton from "./FillValueButton.vue";

/**
 * A value typed in the flow's window instead of the tile: a duration (0.17.3, Fund 76, owner 21.12.:
 * „damit der user gar nicht erst rätseln muss“), a text over several lines and a formula (0.18,
 * Fund 179). They do not fit beside a tile's name, so the tile shows them short, and a click opens
 * the same window as in the flow (no new pattern). Looking never changes a value: "Übernehmen"
 * without a change sends nothing, and a change keeps the form the value had ("00:05" stays text,
 * seconds stay a number; `joinDuration`).
 */
const props = defineProps<{
  ingredient: Ingredient;
  /** The value given; undefined: none (HA takes the default). */
  value: unknown;
  /** The editor the flow has for this selector and value. */
  editor: ValueEditor;
  /** The value or the default in words; "" for none. */
  text: string;
  /** What the tile says without a value. */
  placeholder: string;
  isGiven: boolean;
  isRequired: boolean;
}>();

const emit = defineEmits<{
  /** undefined: take the value away. */
  update: [value: unknown];
}>();

const settings = useSettingsStore();
const fillStore = useBlueprintFillStore();

/** What the window hangs at, while it is open. */
const anchor = ref<HTMLElement | null>(null);

const isFormula = computed(() => props.editor.type === "template");
const isMissing = computed(() => !props.text && props.isRequired);
const label = computed(() => `${props.ingredient.name}: ${props.text || props.placeholder}`);

const edit = computed((): ChipEdit => {
  // The window of an own blueprint has no filling, so it cannot say what the places do
  const recipe = fillStore.session?.recipe;
  const { ingredient } = props;

  return {
    path: [],
    title: ingredient.name,
    editor: props.editor,
    value: props.isGiven ? props.value : undefined,
    // Without a value the fields start with the default, and an untouched window leaves it unset
    fallback: ingredient.default,
    isRemovable: props.isGiven && !props.isRequired,
    ...(isFormula.value && recipe && formulaUseOf({ recipe, ingredient })),
  };
});

/** A click opens the window, and closes it again like a chip in the flow. */
function toggle(event: MouseEvent): void {
  anchor.value = anchor.value ? null : (event.currentTarget as HTMLElement);
}

function apply(next: unknown): void {
  anchor.value = null;
  emit("update", next);
}
</script>
