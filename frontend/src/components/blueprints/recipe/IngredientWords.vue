<template>
  <label class="ingredient-words">
    <span class="field-label">{{ t("blueprints.own.name") }}</span>
    <input
      ref="nameInput"
      class="field-input"
      :value="typed.shown('name', ingredient.name)"
      maxlength="200"
      data-window-name
      @input="onWords('name', $event)"
      @blur="typed.leave"
    />
  </label>
  <label class="ingredient-words">
    <span class="field-label">{{ t("blueprints.own.description") }}</span>
    <input
      class="field-input"
      :value="typed.shown('description', ingredient.description)"
      :placeholder="t('blueprints.own.optionalWord')"
      maxlength="500"
      data-window-description
      @input="onWords('description', $event)"
      @blur="typed.leave"
    />
  </label>
</template>

<script setup lang="ts">
import { nextTick, onMounted, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import { useTypedText } from "@/composables/forms/useTypedText";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";

/**
 * Name and explanation of an ingredient in its window (own blueprint). They go into the draft with
 * every key, like the card "Identität": a save that ends while one types would take what still waits
 * in the field (0.17.1, counter-review finding 1).
 */
const props = defineProps<{
  ingredient: Ingredient;
  /** Puts the cursor into the name (a fixed value just became an ingredient). */
  isNameFocused?: boolean;
}>();

const emit = defineEmits<{
  words: [words: { name?: string; description?: string }];
}>();

const { t } = useI18n();
const typed = useTypedText();
const nameInput = useTemplateRef("nameInput");

/** A name left empty is the one from before the typing. */
function onWords(field: "name" | "description", event: Event): void {
  const { text, before } = typed.type({ field, kept: props.ingredient[field], event });
  emit("words", { [field]: text.trim() || (field === "name" ? before : "") });
}

onMounted(() => {
  if (!props.isNameFocused) return;
  void nextTick(() => {
    nameInput.value?.focus();
    nameInput.value?.select();
  });
});
</script>

<style scoped>
.ingredient-words {
  display: grid;
  gap: 4px;
}
</style>
