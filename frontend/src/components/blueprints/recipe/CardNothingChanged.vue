<template>
  <p class="card-nothing-changed" data-recipe-nothing-changed>
    {{ t("blueprints.card.nothingChanged") }}
    <button type="button" class="text-link" data-recipe-show-all @click="emit('showAll')">
      {{ t("blueprints.card.showAll") }}
    </button>
  </p>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

/**
 * A group of the recipe card with nothing changed, while "Geändert" is on (0.17-Fund 42): its head
 * stays and this line says why it is empty, with the way out to "Alle".
 */
const emit = defineEmits<{ showAll: [] }>();
const { t } = useI18n();
</script>

<style scoped>
.card-nothing-changed {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}
</style>
