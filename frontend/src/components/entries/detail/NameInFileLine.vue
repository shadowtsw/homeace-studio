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
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { NameInFileState } from "@/services/entriesService";

/** "In der Datei steht noch „…“. · Angleichen" under the name field, only while it differs. */
defineProps<{
  state: NameInFileState | null;
  isBusy: boolean;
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
  font-size: 12.5px;
  line-height: 1.45;
}
</style>
