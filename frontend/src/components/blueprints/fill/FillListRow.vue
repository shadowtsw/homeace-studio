<template>
  <button
    type="button"
    class="pick-row fill-row"
    :class="{
      'fill-row--on': isChosen,
      'fill-row--self': blocked.isBlocked.value,
      'fill-row--entry': entry,
      'fill-row--entity': !entry,
    }"
    :aria-pressed="isChosen"
    :aria-disabled="blocked.isBlocked.value || undefined"
    :data-fill-candidate="row.id"
    :data-fill-kind="kind"
    @pointerdown="press"
    @dragstart.prevent
    @click="blocked.run(() => emit('toggle'))"
  >
    <ThingFace
      :kind="entry ? 'entry' : 'entity'"
      block="fill-row"
      :icon="isChosen ? 'mdi:check' : entry?.icon"
      :fallback="isChosen ? 'mdi-check' : icon"
      :tone="entry && !isChosen ? `kind-${entry.kind}` : undefined"
      :state="stateText"
      :is-state-off="isUnavailable"
    >
      <template #name>
        <span class="pick-clip fill-row__name-text" :title="row.name">{{ name }}</span>
        <!-- The open entry itself: pale like a row that cannot join, the click says why -->
        <span v-if="selfLabel" class="fill-row__badge" data-fill-self>{{ selfLabel }}</span>
        <!-- A value of another domain set before (0.18): the triangle of the tile, a click takes it out -->
        <span
          v-if="row.isOtherKind"
          class="mdi mdi-alert-outline fill-row__warn"
          :title="t('blueprints.fill.list.otherKindRow')"
          :aria-label="t('blueprints.fill.list.otherKindRow')"
          data-fill-other-kind-row
        />
      </template>
      <template #sub>
        <!-- After a click on the pale row: why, in place of the second line (Fund 19) -->
        <span v-if="blocked.shown.value" class="fill-row__why" role="alert" data-blocked-reason>
          {{ blocked.shown.value }}
        </span>
        <span v-else-if="isIdShown" class="mono">{{ row.id }}</span>
        <template v-else>{{ sub }}</template>
      </template>
    </ThingFace>
    <span class="mdi mdi-drag-vertical row-grip" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { DRAG_KIND, pressToDrag } from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import ThingFace from "@/components/common/ThingFace.vue";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { DOMAIN_ICON, FALLBACK_DOMAIN_ICON } from "@/constants/domainIcons";
import { useCurrentStateText } from "@/composables/texts/useCurrentStateText";
import { useSettingsStore } from "@/stores/settingsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { deviceToName } from "@/utils/entities/entityWhere";
import { entrySubtitle } from "@/utils/entries/entrySubtitle";
import type { FillRow } from "@/utils/blueprints/fillCandidates";
import { kindOfRow } from "@/utils/blueprints/targetCandidates";

/**
 * One thing the marked ingredient can take; ticked when it is in. A click puts it into the marked
 * tile; dragged, it goes onto any tile that takes it (0.17-Fund 2). An entity, a device, or an area
 * of a target (0.17.3, Fund 59).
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
const entriesStore = useEntriesStore();
const settings = useSettingsStore();
const currentStateText = useCurrentStateText();
const plainDrag = usePlainEntityDrag();
/** A row that cannot go in is pale; a click says why, and a drop onto the place says it in grey. */
const blocked = useBlockedReason(() => props.blockedWhy);

const kind = computed(() => kindOfRow(props.row));
/** The symbol of the kind: an area as in the navigation, a device, an entity by its domain. */
const icon = computed(() => {
  if (kind.value === "area") return "mdi-map-marker-outline";
  if (kind.value === "device") return "mdi-devices";
  return DOMAIN_ICON[props.row.id.split(".")[0] ?? ""] ?? "mdi-shape-outline";
});

/**
 * Pressed and moved: dragged. An entity goes like a row of the entity list (a flow, a folder or
 * an area takes it there too); a device and an area have their own kind, which only a tile takes.
 */
function press(event: PointerEvent): void {
  pressToDrag(event, () => {
    const { id, name } = props.row;
    const look = { icon: null, fallback: icon.value ?? FALLBACK_DOMAIN_ICON, tone: "", name };
    if (kind.value !== "entity") return { kind: DRAG_KIND[kind.value], id, ids: [id], look };

    const entity = lookups.entities.find((item) => item.entityId === id);
    if (entity) plainDrag.start(entity);
    return { kind: DRAG_KIND.entity, id, ids: [id], look, onEnd: plainDrag.end };
  });
}
/** The entry behind it (script, scene, helper, automation): its tile has the kind's color and its own icon. */
const entry = computed(() =>
  kind.value !== "entity"
    ? null
    : (entriesStore.entries.find((item) => item.entityId === props.row.id) ?? null),
);
/** The entity behind it (not a device): its short name, device and state, like the normal list. */
const entity = computed(() =>
  kind.value !== "entity"
    ? null
    : (lookups.entities.find((item) => item.entityId === props.row.id) ?? null),
);
const option = computed(() => (entry.value ? null : entity.value));
const name = computed(() => option.value?.shortName ?? props.row.name);
/** A helper for a value shows what it holds on the right ("21 °C"); an entity its state; an entry none. */
const stateText = computed(() => {
  if (props.row.state === undefined && !option.value) return undefined;

  return entity.value ? currentStateText(entity.value) : props.row.state;
});
/** HA has no state for it right now: the state shows in the warning color, as in the picker. */
const isUnavailable = computed(() => entity.value?.state === "unavailable");
/**
 * The ID takes the second line of an entity with technical details, and always when another
 * active entity has its full name (0.17.3).
 */
const isIdShown = computed(
  () =>
    kind.value === "entity" &&
    (settings.isTechnicalDetailsVisible || lookups.doubleNameIds.has(props.row.id)),
);
/**
 * Second line: "Skript · Bereich" for an entry, "Gerät · Bereich" for an entity (the device only
 * where the name does not say it) and a device, just "Bereich" for an area.
 */
const sub = computed(() => {
  if (kind.value === "area") return t("blueprints.fill.list.area");
  if (entry.value) return entrySubtitle({ entry: entry.value, where: props.areaName, t });
  const first = props.row.isDevice
    ? t("blueprints.fill.list.device")
    : deviceToName({ label: name.value, deviceName: option.value?.deviceName });
  return [first, props.areaName].filter(Boolean).join(" · ");
});
</script>

<style scoped>
/*
 * The look of the face (tile, name, second line, state) is ThingFace, the same as in the normal list;
 * the padding is that of its rows, so an entry and an entity are as tall as there. This one is
 * dragged, not only clicked.
 */
.fill-row {
  cursor: grab;
}

.fill-row--entry {
  padding: 9px 10px;
}

.fill-row--entity {
  padding: 6px 10px 6px 12px;
}

.fill-row--on,
.fill-row--on:hover {
  border-color: var(--accent);
  background: var(--surface);
}

.fill-row--on :deep(.fill-row__icon) {
  background: var(--accent-soft);
  color: var(--accent);
}

/* The open entry itself cannot join: pale, like the rows of the entity list that do not fit */
.fill-row--self .fill-row__name-text,
.fill-row--self :deep(.fill-row__icon) {
  color: var(--faint);
}

.fill-row__badge {
  flex: none;
  padding: 0 6px;
  border-radius: 6px;
  background: var(--sunken);
  color: var(--muted);
  font-size: var(--font-size-11);
  font-weight: 600;
}

/* A value of another domain set before: the warning sign of its tile (0.18) */
.fill-row__warn {
  flex: none;
  color: var(--warn);
  font-size: var(--font-size-14);
}

/* The reason is read whole: it wraps instead of ending in an ellipsis */
.fill-row__why {
  color: var(--warn);
  font-weight: 600;
  white-space: normal;
}
</style>
