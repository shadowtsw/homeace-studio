<template>
  <button
    type="button"
    class="fill-row"
    :class="{ 'fill-row--on': isChosen }"
    :aria-pressed="isChosen"
    :data-fill-candidate="row.id"
    @pointerdown="press"
    @dragstart.prevent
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

import { DRAG_KIND, pressToDrag } from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import { DOMAIN_ICON, FALLBACK_DOMAIN_ICON } from "@/constants/domainIcons";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { FillRow } from "@/utils/blueprints/fillCandidates";

/**
 * One thing the marked ingredient can take; ticked when it is in. A click puts it into the marked
 * tile; dragged, it goes onto any tile that takes it (0.17-Fund 2).
 */
const props = defineProps<{
  row: FillRow;
  isChosen: boolean;
  areaName: string | null;
}>();

const emit = defineEmits<{ toggle: [] }>();

const { t } = useI18n();
const lookups = useLookupsStore();
const plainDrag = usePlainEntityDrag();

const icon = computed(() =>
  props.row.isDevice
    ? "mdi-devices"
    : (DOMAIN_ICON[props.row.id.split(".")[0] ?? ""] ?? "mdi-shape-outline"),
);

/**
 * Pressed and moved: dragged. An entity goes like a row of the entity list (a flow, a folder or
 * an area takes it there too); a device has its own kind, which only a tile takes.
 */
function press(event: PointerEvent): void {
  pressToDrag(event, () => {
    const { id, name, isDevice } = props.row;
    const look = { icon: null, fallback: icon.value ?? FALLBACK_DOMAIN_ICON, tone: "", name };
    if (isDevice) return { kind: DRAG_KIND.device, id, ids: [id], look };

    const entity = lookups.entities.find((item) => item.entityId === id);
    if (entity) plainDrag.start(entity);
    return { kind: DRAG_KIND.entity, id, ids: [id], look, onEnd: plainDrag.end };
  });
}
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
  cursor: grab;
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
