<template>
  <ChipEditorPopover
    v-if="edit && store.anchor"
    :key="store.openKey ?? ''"
    :edit="edit"
    :anchor="store.anchor"
    :is-technical-details-visible="isTechnicalDetailsVisible"
    :used-ids="[]"
    :area-id="null"
    @apply="apply"
    @close="store.close"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from "vue";

import ChipEditorPopover from "@/components/flow/ChipEditorPopover.vue";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useFillFormulaStore } from "@/stores/fillFormulaStore";
import type { ChipEdit } from "@/types/editor";
import { formulaUseOf } from "@/utils/blueprints/formulaUse";
import {
  defaultFormulaOf,
  formulaToOpen,
  typedFormulaValue,
} from "@/utils/blueprints/formulaValues";

/**
 * The formula window of an ingredient while filling in a blueprint (0.18, Fund 161): the same window
 * as in the flow, without its switch, because the tile itself holds the fixed value. Looking never
 * changes a value: "Übernehmen" without a change or with an empty formula keeps what was there.
 */
defineProps<{ isTechnicalDetailsVisible: boolean }>();

const fillStore = useBlueprintFillStore();
const store = useFillFormulaStore();

const session = computed(() => fillStore.session);
const ingredient = computed(() => {
  const key = store.openKey;
  return key ? (session.value?.recipe.ingredients.find((item) => item.key === key) ?? null) : null;
});

const edit = computed((): ChipEdit | null => {
  const own = ingredient.value;
  const recipe = session.value?.recipe;
  if (!own || !recipe) return null;

  const given = session.value?.values[own.key];
  const { field } = own;

  return {
    path: [],
    title: own.name,
    editor: { type: "template" },
    // Not given: a formula the blueprint has as its default is where to start from
    value: formulaToOpen({ field, value: given }) ?? undefined,
    ...(given === undefined && { fallback: defaultFormulaOf(own) ?? undefined }),
    isRemovable: false,
    ...formulaUseOf({ recipe, ingredient: own }),
  };
});

function apply(text: unknown): void {
  const own = ingredient.value;
  if (own && typeof text === "string") {
    session.value?.setValue(own.key, typedFormulaValue({ field: own.field, text }));
  }
  store.close();
}

// The ingredient is gone (another entry, the form dropped): so is its window
watch(ingredient, (current) => {
  if (!current) store.close();
});
onBeforeUnmount(store.close);
</script>
