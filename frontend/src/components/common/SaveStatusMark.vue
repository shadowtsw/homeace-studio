<template>
  <!-- Next to a field that saves itself: a spinner while saving (after 0.3 s), then ✓ for a moment
       (decision 28.11.2026, "Lade-Anzeigen"). Keeps its width, so the row never moves. -->
  <span class="save-status-mark" :class="`save-status-mark--${state}`" role="status">
    <span v-if="state === 'saving'" class="busy-spin" :aria-label="t('common.busy.saving')" />
    <span
      v-else-if="state === 'saved'"
      class="mdi mdi-check"
      :aria-label="t('common.busy.saved')"
    />
  </span>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

export type SaveMarkState = "idle" | "saving" | "saved";

defineProps<{ state: SaveMarkState }>();

const { t } = useI18n();
</script>

<style scoped>
.save-status-mark {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 18px;
  color: var(--muted);
}

.save-status-mark--saved {
  color: var(--ok);
}
</style>
