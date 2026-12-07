<template>
  <button
    type="button"
    class="fill-row"
    :class="{ 'fill-row--on': isChosen }"
    :aria-pressed="isChosen"
    :data-fill-candidate="row.id"
    @click="emit('toggle')"
  >
    <span class="fill-row__icon">
      <span class="mdi" :class="isChosen ? 'mdi-check' : icon" />
    </span>
    <span class="fill-row__main">
      <span class="fill-row__name" :title="row.name">{{ row.name }}</span>
      <span class="fill-row__sub">{{ sub }}</span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { DOMAIN_ICON } from "@/constants/domainIcons";
import type { FillRow } from "@/utils/blueprints/fillCandidates";

/** One thing the marked ingredient can take; ticked when it is in. */
const props = defineProps<{
  row: FillRow;
  isChosen: boolean;
  areaName: string | null;
}>();

const emit = defineEmits<{ toggle: [] }>();

const { t } = useI18n();

const icon = computed(() =>
  props.row.isDevice
    ? "mdi-devices"
    : (DOMAIN_ICON[props.row.id.split(".")[0] ?? ""] ?? "mdi-shape-outline"),
);
const sub = computed(() =>
  [
    props.row.isDevice ? t("blueprints.fill.list.device") : props.row.id,
    props.areaName,
    props.row.state,
  ]
    .filter(Boolean)
    .join(" · "),
);
</script>

<style scoped>
.fill-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 7px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: none;
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.fill-row:hover {
  background: var(--hover);
}

.fill-row--on,
.fill-row--on:hover {
  border-color: var(--accent);
  background: var(--surface);
}

.fill-row__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 17px;
}

.fill-row--on .fill-row__icon {
  background: var(--accent-soft);
  color: var(--accent);
}

.fill-row__main {
  display: grid;
  min-width: 0;
}

.fill-row__name,
.fill-row__sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fill-row__sub {
  color: var(--muted);
  font-size: 12px;
}
</style>
