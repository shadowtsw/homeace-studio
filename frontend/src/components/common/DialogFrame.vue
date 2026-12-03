<template>
  <div class="dialog-frame" role="presentation" @click.self="emit('close')">
    <form
      class="dialog-frame__panel"
      :class="{ 'dialog-frame__panel--wide': isWide, 'dialog-frame__panel--fixed': isFixed }"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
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

defineProps<{
  title: string;
  /** For dialogs with long lists, like the tidy-up assistant; the buttons then stay in view. */
  isWide?: boolean;
  /**
   * A fixed height: choices inside that show more fields (an own icon, a note) scroll instead of
   * making the dialog grow (rule "Dialog size" in docs/ui/layout.md). The slot is then one element.
   */
  isFixed?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  submit: [];
}>();

onKeyStroke("Escape", () => emit("close"));
</script>

<style scoped>
.dialog-frame {
  position: fixed;
  inset: 0;
  z-index: 110;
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
  font: 700 20px/1.2 var(--font-display);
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

.dialog-frame__panel--wide {
  width: min(780px, 100%);
}

/* Title, one scrolling body (the slot), the buttons */
.dialog-frame__panel--fixed {
  grid-template-rows: auto minmax(0, 1fr) auto;
  height: min(620px, 90vh);
}

.dialog-frame__panel--fixed > :nth-child(2) {
  overflow: auto;
}

.dialog-frame__panel--wide .dialog-frame__buttons {
  border-top: 1px solid var(--line);
}
</style>
