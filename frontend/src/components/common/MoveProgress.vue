<template>
  <span class="move-progress" role="status" :title="label" :aria-label="label">
    <span class="busy-spin" />
    <span v-if="progress.total > 1">{{ progress.done }} / {{ progress.total }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

/**
 * Rows on their way to a folder or an area (0.17.0, F2; areas 0.17.1, Fund 48): a spinner and,
 * when several go, how many are through. It takes the place of the count in the navigation, so
 * the parent gives it its own count class (size, hover rules).
 */
const props = defineProps<{ progress: { done: number; total: number } }>();

const { t } = useI18n();
const label = computed(() => t("nav.moveProgress", props.progress));
</script>

<style scoped>
.move-progress {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  white-space: nowrap;
}
</style>
