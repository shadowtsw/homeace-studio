<template>
  <button
    type="button"
    class="tile-jump"
    :title="t('blueprints.share.toStep')"
    :aria-label="t('blueprints.share.toStep')"
    data-tile-jump
    @pointerdown.stop
    @click.stop="emit('jump')"
  >
    <span class="mdi mdi-crosshairs-gps" />
  </button>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

/**
 * "Zur Stelle" in the corner of an ingredient's tile (0.17.0, Fund 25): a click on the tile only
 * marks it, this goes to the first place in the flow. Narrow: its own area of the tile.
 */
const emit = defineEmits<{ jump: [] }>();

const { t } = useI18n();
</script>

<style scoped>
.tile-jump {
  position: absolute;
  top: 3px;
  right: 4px;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--muted);
  font-size: var(--font-size-16);
  cursor: pointer;
}

.tile-jump:hover,
.tile-jump:focus-visible {
  background: var(--sunken);
  color: var(--accent);
}

/* Narrow: the tile is split, a fifth (at least 44 px) is this area, a line between (a frame, no
   coloured strip) */
@media (max-width: 820px) {
  .tile-jump {
    position: static;
    width: auto;
    height: auto;
    border-left: 1px solid var(--line);
    border-radius: 0 9px 9px 0;
    background: var(--surface-2);
    font-size: var(--font-size-22);
  }

  .tile-jump:hover,
  .tile-jump:focus-visible {
    background: var(--hover);
  }

  :global(.recipe-tile--marked) .tile-jump {
    border-left-color: var(--accent);
  }
}
</style>
