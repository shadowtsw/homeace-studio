<template>
  <!-- In the place and the look of "Automatisch gespeichert" (SaveFooter): quiet, no message -->
  <div v-if="note" class="earlier-line" role="status" data-earlier>
    <span v-if="note.isAway" class="mdi mdi-cloud-off-outline earlier-line__icon" />
    <span v-else class="mdi mdi-sync earlier-line__icon earlier-line__icon--spin" />
    <span>{{ note.text }}</span>
  </div>
</template>

<script setup lang="ts">
import { useReconciling } from "@/composables/detailCache/useReconciling";

/**
 * At the bottom of the details: what stands there is from before, and HA has not answered about it
 * yet, or cannot be reached (docs/features/detail-cache.md).
 */
const props = defineProps<{ entityId: string }>();

const { note } = useReconciling({ entityId: () => props.entityId });
</script>

<style scoped>
.earlier-line {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 28px;
  border-top: 1px solid var(--line);
  background: var(--surface);
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.earlier-line__icon {
  font-size: var(--font-size-16);
}

.earlier-line__icon--spin {
  animation: earlier-line-spin 1.2s linear infinite;
}

@keyframes earlier-line-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 820px) {
  .earlier-line {
    padding-inline: max(16px, env(safe-area-inset-left, 0px));
    padding-bottom: calc(9px + env(safe-area-inset-bottom, 0px));
  }
}

@media (prefers-reduced-motion: reduce) {
  .earlier-line__icon--spin {
    animation: none;
  }
}
</style>
