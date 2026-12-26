<template>
  <p v-if="names.length > 0" class="own-skipped-note" data-own-skipped>
    <span class="mdi mdi-lock-outline" />
    <span>
      <b>{{ t("blueprints.own.skipped.title") }}</b>
      {{ t("blueprints.own.skipped.text", { names: names.join(", ") }) }}
    </span>
  </p>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

/**
 * "Blueprint daraus machen": things that stay fixed everywhere, because a formula names them in a
 * way HomeAce cannot replace safely (review 16.12., finding 14). A calm line before anything is
 * clicked, in the look of the import preview's notes (NewerHaNote). Names are plain text.
 */
defineProps<{
  names: readonly string[];
}>();

const { t } = useI18n();
</script>

<style scoped>
.own-skipped-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--fg);
  font-size: var(--font-size-13);
  line-height: 1.45;
}

.own-skipped-note .mdi {
  color: var(--muted);
}
</style>
