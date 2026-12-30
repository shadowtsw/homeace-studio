<template>
  <div class="toast-host" aria-live="polite">
    <div
      v-for="toast in toastStore.toasts"
      :key="toast.id"
      class="toast-host__toast"
      :class="`toast-host__toast--${toast.tone}`"
      :role="toast.tone === 'error' ? 'alert' : 'status'"
    >
      <span class="mdi" :class="TONE_ICON[toast.tone]" />
      <div>
        <span>{{ toast.text }}</span>
        <small v-if="toast.detail" class="toast-host__detail" data-toast-detail>
          {{ toast.detail }}
        </small>
      </div>
      <button
        v-if="toast.action"
        class="toast-host__undo"
        type="button"
        @click="
          () => {
            toastStore.dismiss(toast.id);
            toast.action?.run();
          }
        "
      >
        {{ toast.action.label }}
      </button>
      <button
        v-if="toast.undo"
        class="toast-host__undo"
        type="button"
        @click="
          () => {
            toastStore.dismiss(toast.id);
            toast.undo?.();
          }
        "
      >
        {{ t("toast.undo") }}
      </button>
      <button
        class="toast-host__close"
        type="button"
        :aria-label="t('toast.close')"
        @click="toastStore.dismiss(toast.id)"
      >
        <span class="mdi mdi-close" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { useToastStore, type ToastTone } from "@/stores/toastStore";

const TONE_ICON: Record<ToastTone, string> = {
  success: "mdi-check-circle",
  error: "mdi-alert-circle-outline",
  info: "mdi-timer-sand",
};

const { t } = useI18n();
const toastStore = useToastStore();
</script>

<style scoped>
.toast-host {
  position: fixed;
  left: 50%;
  bottom: calc(20px + env(safe-area-inset-bottom, 0px));
  z-index: var(--layer-120);
  display: grid;
  justify-items: center;
  gap: 8px;
  width: max-content;
  max-width: calc(100vw - 32px);
  transform: translateX(-50%);
  /* Only the messages take clicks, not the see-through room beside and between them (Fund 125) */
  pointer-events: none;
}

.toast-host__toast {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 8px 10px 16px;
  border-radius: var(--radius-md);
  background: var(--fg);
  color: var(--bg);
  box-shadow: var(--shadow);
  font-size: var(--font-size-13-5);
  animation: toast-in 0.22s ease-out;
  pointer-events: auto;
}

.toast-host__toast--success .mdi:first-child {
  color: var(--ok);
}

.toast-host__toast--error .mdi:first-child {
  color: var(--err);
}

.toast-host__toast--info .mdi:first-child {
  color: var(--warn);
}

/* The second line (a new entity ID after bringing one back): quieter than the text */
.toast-host__detail {
  display: block;
  margin-top: 2px;
  opacity: 0.75;
  font-size: var(--font-size-12-5);
}

.toast-host__close {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: inherit;
  opacity: 0.7;
  cursor: pointer;
}

.toast-host__close:hover {
  opacity: 1;
}

@keyframes toast-in {
  from {
    transform: translateY(8px);
    opacity: 0;
  }
}

.toast-host__undo {
  margin-left: 4px;
  padding: 2px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--accent);
  cursor: pointer;
  font: inherit;
  font-weight: 700;
}

.toast-host__undo:hover {
  background: var(--accent-soft);
}
</style>
