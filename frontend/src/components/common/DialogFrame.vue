<template>
  <div class="dialog-frame" role="presentation" v-bind="backdrop">
    <form
      class="dialog-frame__panel"
      :class="{
        'dialog-frame__panel--wide': isWide,
        'dialog-frame__panel--fixed': isFixedHeight,
      }"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      data-own-scroll
      @submit.prevent="emit('submit')"
    >
      <h2>{{ title }}</h2>
      <slot />
      <div class="dialog-frame__buttons">
        <slot name="buttons" />
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import { onKeyStroke } from "@vueuse/core";

import { useBackdropClose } from "@/composables/panels/useBackdropClose";
import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";

const props = defineProps<{
  title: string;
  /** For dialogs with long lists, like the tidy-up assistant; the buttons then stay in view. */
  isWide?: boolean;
  /** Keeps one height while choices inside change what is shown (a popup never resizes on clicks). */
  isFixedHeight?: boolean;
  /** An action of the dialog runs: it cannot be left, like its greyed "Abbrechen" (Fund 124). */
  isBusy?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  submit: [];
}>();

function close(): void {
  if (!props.isBusy) emit("close");
}

// Not when a field inside used Escape itself, e.g. the code editor closing its search (Fund 108)
onKeyStroke("Escape", (event) => {
  if (!event.defaultPrevented) close();
});
// Only a press that began on the backdrop closes: marking text and letting go outside stays open
const backdrop = useBackdropClose(() => close());
// Scrolling inside stays inside: the page behind stands still (0.17-Fund 6, usePageScrollLock)
usePageScrollLock();
</script>

<style scoped>
.dialog-frame {
  position: fixed;
  inset: 0;
  z-index: var(--layer-110);
  display: grid;
  place-items: center;
  padding: 20px max(16px, env(safe-area-inset-right, 0px)) 20px
    max(16px, env(safe-area-inset-left, 0px));
  background: var(--scrim);
}

.dialog-frame__panel {
  display: grid;
  gap: 12px;
  width: min(520px, 100%);
  max-height: 90vh;
  overflow: auto;
  padding: 22px;
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.dialog-frame__panel h2 {
  margin: 0;
  font: 700 var(--font-size-20)/1.2 var(--font-display);
}

/* The buttons stay in view in every dialog; long contents scroll above them. */
.dialog-frame__buttons {
  position: sticky;
  bottom: -22px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin: 4px -22px -22px;
  padding: 12px 22px 16px;
  background: var(--surface);
}

/* One height for every choice inside; short contents leave room, the buttons stay at the bottom. */
.dialog-frame__panel--fixed {
  display: flex;
  flex-direction: column;
  height: min(760px, 90vh);
}

.dialog-frame__panel--fixed > *,
.dialog-frame__panel--fixed > :slotted(*) {
  flex: none;
}

.dialog-frame__panel--fixed .dialog-frame__buttons {
  margin-top: auto;
}

.dialog-frame__panel--wide {
  width: min(780px, 100%);
}

.dialog-frame__panel--wide .dialog-frame__buttons {
  border-top: 1px solid var(--line);
}
</style>
