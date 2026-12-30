<template>
  <DialogFrame
    :is-busy="isBusy"
    :title="t('duplicate.title', { name })"
    @close="emit('cancel')"
    @submit="emit('choose', true)"
  >
    <p class="duplicate-dialog__text">{{ t("duplicate.text") }}</p>

    <template #buttons>
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("common.cancel") }}
      </button>
      <button
        class="btn"
        type="button"
        :disabled="isBusy"
        data-duplicate-without
        @click="emit('choose', false)"
      >
        {{ t("duplicate.without") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :disabled="isBusy"
        :aria-busy="isBusy"
        data-duplicate-with
      >
        {{ t("duplicate.with") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";

/**
 * "Duplizieren" of an entry with unsaved edits: should they go into the copy (owner 22.12.)? With
 * them, they lie on the copy as unsaved work; the original keeps its own.
 */
defineProps<{ name: string; isBusy: boolean }>();

const emit = defineEmits<{ cancel: []; choose: [withEdits: boolean] }>();

const { t } = useI18n();
</script>

<style scoped>
.duplicate-dialog__text {
  margin: 0;
  color: var(--muted);
}
</style>
