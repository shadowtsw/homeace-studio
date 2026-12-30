<template>
  <DialogFrame
    :is-busy="isBusy && !isWaiting"
    :title="title"
    @close="emit('cancel')"
    @submit="emit('confirm')"
  >
    <p class="confirm-dialog__text">{{ text }}</p>
    <slot />

    <template #buttons>
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ cancelLabel ?? t("common.cancel") }}
      </button>
      <button
        class="btn btn--danger confirm-dialog__danger"
        type="submit"
        :disabled="isBusy"
        :aria-busy="isBusy"
      >
        {{ confirmLabel }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import DialogFrame from "./DialogFrame.vue";

defineProps<{
  title: string;
  text: string;
  confirmLabel: string;
  isBusy: boolean;
  /** The button that keeps things as they are; "Abbrechen" when not given. */
  cancelLabel?: string;
  /** Locked only because an answer is still missing, nothing runs: Escape may leave. */
  isWaiting?: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [];
}>();

const { t } = useI18n();
</script>

<style scoped>
.confirm-dialog__text {
  margin: 0;
  color: var(--muted);
}
</style>
