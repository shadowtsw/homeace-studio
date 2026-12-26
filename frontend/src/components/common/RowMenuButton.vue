<template>
  <!-- Opened by useContextMenuTriggers (data-ctx-button); its keys never reach the row -->
  <button
    type="button"
    class="row-menu-button"
    :class="{ 'row-menu-button--plain': isPlain }"
    draggable="false"
    :data-ctx-button="ctxKey"
    :aria-label="t('contextMenu.moreFor', { name })"
    :title="t('contextMenu.moreFor', { name })"
    aria-haspopup="menu"
    @pointerdown.stop
    @keydown.enter.stop
    @keydown.space.stop
  >
    <span class="mdi mdi-dots-vertical" />
  </button>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

/**
 * "⋮" of a row or node: the same context menu as a right click. Always shown on touch screens,
 * on desktop while the pointer is over the row or the row has the focus.
 */
defineProps<{
  /** The element's key (`contextKey`), the same as its `data-ctx`. */
  ctxKey: string;
  /** Its name, for the label "Menü für „…“". */
  name: string;
  /** Inside an action bar that shows and hides itself (tree nodes): always visible there. */
  isPlain?: boolean;
}>();

const { t } = useI18n();
</script>

<style scoped>
.row-menu-button {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: none;
  color: var(--muted);
  font-size: var(--font-size-18);
  cursor: pointer;
  opacity: 0;
}

:hover > .row-menu-button,
:focus-within > .row-menu-button,
.row-menu-button:focus-visible {
  opacity: 1;
}

.row-menu-button--plain {
  opacity: 1;
}

.row-menu-button:hover {
  background: var(--sunken);
  color: var(--fg);
}

@media (hover: none) {
  .row-menu-button {
    opacity: 1;
  }
}
</style>
