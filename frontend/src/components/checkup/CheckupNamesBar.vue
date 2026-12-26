<template>
  <!-- Above the rows of "Name in der Datei weicht ab": the rows are the preview (question 4b) -->
  <div class="checkup-names" data-checkup-names>
    <button
      class="btn btn--sm btn--primary"
      type="button"
      :disabled="isRunning"
      :aria-busy="isRunning"
      data-align-all
      @click="emit('alignAll')"
    >
      <template v-if="progress">
        <span class="busy-spin" />{{ t("checkup.names.progress", progress) }}
      </template>
      <template v-else>
        <span class="mdi mdi-rename-outline" />{{ t("checkup.names.alignAll", { count }) }}
      </template>
    </button>
    <p v-if="notice" class="checkup-names__notice" role="status" data-align-notice>
      {{ notice }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { AlignProgress } from "@/composables/actions/useAlignNames";

/** "Alle angleichen (n)", how far it is while it runs, and what was aligned and what not after. */
defineProps<{
  count: number;
  progress: AlignProgress | null;
  notice: string | null;
  isRunning: boolean;
}>();

const emit = defineEmits<{ alignAll: [] }>();

const { t } = useI18n();
</script>

<style scoped>
.checkup-names {
  display: grid;
  justify-items: start;
  gap: 8px;
  margin-bottom: 4px;
}

.checkup-names .btn {
  gap: 6px;
}

.checkup-names__notice {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
  line-height: 1.45;
}
</style>
