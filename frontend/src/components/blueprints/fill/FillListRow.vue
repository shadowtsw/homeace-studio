<template>
  <button
    type="button"
    class="fill-row"
    :class="{ 'fill-row--on': isChosen, 'fill-row--self': blocked.isBlocked.value }"
    :aria-pressed="isChosen"
    :aria-disabled="blocked.isBlocked.value || undefined"
    :data-fill-candidate="row.id"
    @pointerdown="press"
    @dragstart.prevent
    @click="blocked.run(() => emit('toggle'))"
  >
    <span class="fill-row__icon">
      <span class="mdi" :class="isChosen ? 'mdi-check' : icon" />
    </span>
    <span class="fill-row__main">
      <span class="fill-row__name">
        <span class="fill-row__name-text" :title="row.name">{{ row.name }}</span>
        <!-- The open entry itself: pale like a row that cannot join, the click says why -->
        <span v-if="selfLabel" class="fill-row__badge" data-fill-self>{{ selfLabel }}</span>
      </span>
      <!-- After a click on the pale row: why, in place of the second line (Fund 19) -->
      <span
        v-if="blocked.shown.value"
        class="fill-row__sub fill-row__why"
        role="alert"
        data-blocked-reason
      >
        {{ blocked.shown.value }}
      </span>
      <span v-else class="fill-row__sub">{{ sub }}</span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { DRAG_KIND, pressToDrag } from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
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
  /** Why it cannot be taken (a place the flow does not use, the open entry itself in A4). */
  blockedWhy?: string | null;
  /** The open entry itself (A4): the label beside its name. */
  selfLabel?: string;
}>();

const emit = defineEmits<{ toggle: [] }>();

const { t } = useI18n();
const lookups = useLookupsStore();
const plainDrag = usePlainEntityDrag();
/** A row that cannot go in is pale; a click says why, and a drop onto the place says it in grey. */
const blocked = useBlockedReason(() => props.blockedWhy);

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

.fill-row__name {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.fill-row__name-text,
.fill-row__sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The open entry itself cannot join: pale, like the rows of the entity list that do not fit */
.fill-row--self .fill-row__name-text,
.fill-row--self .fill-row__icon {
  color: var(--faint);
}

.fill-row__badge {
  flex: none;
  padding: 0 6px;
  border-radius: 6px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
}

/* The reason is read whole: it wraps instead of ending in an ellipsis */
.fill-row__sub.fill-row__why {
  color: var(--warn);
  font-weight: 600;
  white-space: normal;
}

.fill-row__sub {
  color: var(--muted);
  font-size: 12px;
}
</style>
