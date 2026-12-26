<template>
  <!-- The pattern of EntityIdField's suggestion: a hint line with a text link (question 4) -->
  <p v-if="state?.status === 'differs'" class="name-file" data-name-in-file>
    <span class="mdi mdi-information-outline" />
    <span>
      {{ t("detail.nameInFile", { alias: state.alias }) }} ·
      <button
        class="text-link"
        type="button"
        :disabled="isBusy"
        :aria-busy="isBusy"
        data-name-align
        @click="emit('align')"
      >
        {{ t("detail.nameAlign") }}
      </button>
    </span>
  </p>
  <!-- Another entry is being read: the place of the line before stays, so nothing below jumps -->
  <p v-else-if="keepsPlace" class="name-file" aria-hidden="true" data-name-place>&nbsp;</p>
  <!-- The running line of the version dialogs and "Eigene Vorlage" (question 6): a hint, no lock -->
  <p v-if="running" class="name-file name-file--running" data-name-running>
    <span class="mdi mdi-play-circle-outline" />{{ running }}
  </p>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { NameInFileState } from "@/services/entriesService";

/**
 * "In der Datei steht noch „…“. · Angleichen" under the name field, only while it differs, and
 * "Läuft gerade: …" while saving the name or "Angleichen" would end a run.
 */
defineProps<{
  state: NameInFileState | null;
  isBusy: boolean;
  /** Keeps one empty line while the state of another entry is read. */
  keepsPlace?: boolean;
  running?: string;
}>();

const emit = defineEmits<{ align: [] }>();

const { t } = useI18n();
</script>

<style scoped>
.name-file {
  display: flex;
  gap: 6px;
  margin: 2px 0 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
  line-height: 1.45;
}

.name-file--running {
  align-items: center;
  color: var(--warn);
}
</style>
