<template>
  <button
    ref="tile"
    type="button"
    class="fixed-tile"
    :class="{ 'fixed-tile--marked': isMarked, 'fixed-tile--missing': isMissing }"
    :data-fixed-tile="place.path"
    :aria-pressed="isMarked"
    @click="emit('pick', tile as HTMLElement)"
  >
    <span class="fixed-tile__label">
      <span class="mdi" :class="place.icon" />
      <span class="fixed-tile__name" :title="place.title">{{ place.title }}</span>
    </span>
    <span class="fixed-tile__value">
      <template v-if="isMissing">{{ t("blueprints.own.valueMissing") }}</template>
      <template v-else>{{ place.text }}</template>
    </span>
  </button>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import type { FixedPlace } from "@/utils/blueprints/ownPlaces";

/**
 * A fixed value as a tile under "Fest eingestellt" (0.17 dummy version 69): where it sits and what
 * it holds. Every automation from the blueprint has this value.
 */
defineProps<{
  place: FixedPlace;
  isMarked: boolean;
  /** Made fixed without a value: saving waits for one. */
  isMissing: boolean;
}>();

const emit = defineEmits<{ pick: [anchor: HTMLElement] }>();

const { t } = useI18n();
const tile = ref<HTMLElement | null>(null);
</script>

<style scoped>
.fixed-tile {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 3px;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--sunken);
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.fixed-tile:hover {
  background: var(--hover);
}

.fixed-tile--missing {
  border-color: var(--warn);
}

.fixed-tile--marked,
.fixed-tile--marked:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.fixed-tile__label {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  color: var(--muted);
  font-size: var(--font-size-12);
  font-weight: 600;
}

/* A long name wraps inside the tile (Fund 24); the name never pushes the tile wider */
.fixed-tile__name {
  min-width: 0;
  overflow-wrap: anywhere;
}

.fixed-tile__value {
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: var(--font-size-14);
  font-weight: 600;
}

.fixed-tile--missing .fixed-tile__value {
  color: var(--warn);
}
</style>
