<template>
  <div
    class="entry-list-row"
    :class="{
      'entry-list-row--active': isSelected,
      'entry-list-row--off': isOff,
      'entry-list-row--checked': isChecked,
      'entry-list-row--checking': isCheckActive,
      'entry-list-row--moving': isMoving,
      'entry-list-row--misfit': misfitHint !== null,
      'entry-list-row--lifted': session.lifted.value.has(entry.entityId),
    }"
    :title="movingHint ?? misfitHint ?? undefined"
    :data-entity-id="entry.entityId"
    :data-ctx="contextKey({ kind: CONTEXT_KIND.entry, id: entry.entityId })"
    @pointerdown="startPress"
    @mousedown="isRenaming || keepTextUnmarked($event)"
    @dragstart.prevent
  >
    <input
      class="entry-list-row__check"
      type="checkbox"
      :checked="isChecked"
      :class="{ 'entry-list-row__check--blocked': checkBlocked.isBlocked.value }"
      :aria-disabled="checkBlocked.isBlocked.value || undefined"
      :aria-label="t('list.check', { name: entry.name })"
      :title="checkBlocked.reason.value ?? t('list.checkHint')"
      @click="check"
    />
    <component
      :is="isRenaming ? 'div' : 'button'"
      class="entry-list-row__open"
      :type="isRenaming ? undefined : 'button'"
      @click="isRenaming || open($event)"
    >
      <ThingFace
        kind="entry"
        block="entry-list-row"
        :icon="entry.icon"
        :fallback="ENTRY_KIND_ICON[entry.kind]"
        :tone="`kind-${entry.kind}`"
      >
        <template #name>
          <EntryListRowName
            :entry="entry"
            :is-renaming="isRenaming"
            :has-unsaved-changes="hasUnsavedChanges"
            @start-rename="emit('startRename')"
            @rename="(name) => emit('rename', name)"
            @cancel-rename="emit('cancelRename')"
          />
        </template>
        <template #sub>
          <!-- After a click on the locked tick box: why, in place of the second line (Fund 19) -->
          <span
            v-if="checkBlocked.shown.value"
            class="entry-list-row__why"
            role="alert"
            data-blocked-reason
          >
            {{ checkBlocked.shown.value }}
          </span>
          <span v-else-if="isTechnicalDetailsVisible || isDoubleName" class="mono">
            {{ entry.entityId }}
          </span>
          <span v-else>{{ subtitle }}</span>
        </template>
        <template #below>
          <span v-if="isLabelsVisible && entry.labels.length > 0" class="entry-list-row__labels">
            <LabelChip
              v-for="label in entry.labels"
              :key="label.labelId"
              :label="{ name: label.name, color: label.color, icon: null }"
            />
          </span>
        </template>
      </ThingFace>
    </component>
    <EntryListRowActions
      :entry="entry"
      :is-renaming="isRenaming"
      :is-moving="isMoving"
      @act="(entry, action) => emit('act', entry, action)"
      @start-rename="emit('startRename')"
      @duplicate="emit('duplicate')"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import LabelChip from "@/components/labels/LabelChip.vue";
import ThingFace from "@/components/common/ThingFace.vue";
import { ENTRY_KIND_ICON, STATE_OFF, type EntryAction } from "@/constants/entries";
import type { Entry } from "@/types/entry";
import { DRAG_KIND, pressToDrag, useDragSession } from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import { useEntryMoving } from "@/composables/entryList/useMovingHint";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { useOpenGroup } from "@/composables/groups/useOpenGroup";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { CONTEXT_KIND, contextKey } from "@/utils/contextMenu";
import { entrySubtitle } from "@/utils/entries/entrySubtitle";
import { isTickClick, keepTextUnmarked } from "@/utils/entries/rowClick";

import EntryListRowActions from "./EntryListRowActions.vue";
import EntryListRowName from "./EntryListRowName.vue";

const props = defineProps<{
  /** Label chips under the name (setting, off by default). */
  isLabelsVisible?: boolean;
  entry: Entry;
  isSelected: boolean;
  isTechnicalDetailsVisible: boolean;
  /** The flow has edits that are not saved to HA yet. */
  hasUnsavedChanges: boolean;
  /** Ticked for moving several entries at once. */
  isChecked: boolean;
  /** Some row is ticked, so every checkbox is shown clearly. */
  isCheckActive: boolean;
  /** The name is an input right now (double click, pencil or F2). */
  isRenaming?: boolean;
  /**
   * In the area view: why the entry is in the selected area, e.g. "über Bewegungsmelder · auch in
   * Garten"; it replaces the area in the subtitle. Undefined outside the area view.
   */
  areaNote?: string;
}>();

const lookups = useLookupsStore();
const studio = useStudioStore();
const drag = usePlainEntityDrag();
const session = useDragSession();

const emit = defineEmits<{
  select: [entityId: string];
  act: [entry: Entry, action: EntryAction];
  /** Its box was clicked, or the row with Strg, ⌘ or Shift; `withShift` ticks a range. */
  check: [entityId: string, withShift: boolean];
  startRename: [];
  duplicate: [];
  rename: [name: string];
  cancelRename: [];
}>();

const { t } = useI18n();
/** On its way (0.17.0, F3; areas 0.17.1): not dragged or ticked until it is there; the hint says why. */
const { isMoving, movingHint } = useEntryMoving(() => props.entry);
/** The tick box while it cannot tick: dimmed, a click says why in the row (Fund 19). */
const checkBlocked = useBlockedReason(
  () => movingHint.value ?? (props.entry.isInRegistry ? null : t("detail.notInRegistry")),
);

function check(event: MouseEvent): void {
  if (checkBlocked.isBlocked.value) event.preventDefault();
  checkBlocked.run(() => emit("check", props.entry.entityId, event.shiftKey));
}

/** A click on the row: opens the entry, with Strg, ⌘ or Shift ticks it instead. */
function open(event: MouseEvent): void {
  if (isTickClick(event)) check(event);
  else emit("select", props.entry.entityId);
}

const isOff = computed(() => props.entry.isDisabled || props.entry.state === STATE_OFF);
/** Another active entity has its name: the ID in the second line tells them apart (0.17.3). */
const isDoubleName = computed(() => lookups.doubleNameIds.has(props.entry.entityId));
const openGroup = useOpenGroup();
/** While a group is open: why this entry cannot join it (pale like an entry that is off). */
const misfitHint = computed(() =>
  props.entry.isDisabled ? null : openGroup.misfitHint(props.entry.entityId),
);
/**
 * Without technical details: kind and area, e.g. "Automation · Terrasse"; a helper also says which
 * one ("Helfer · Zahl · Terrasse", "Helfer · Leuchten-Gruppe"), unless HomeAce has no word for it.
 */
const subtitle = computed(() =>
  entrySubtitle({
    entry: props.entry,
    where: props.areaNote === undefined ? props.entry.area?.name : props.areaNote,
    t,
  }),
);

/** Pressed and moved: the row is dragged, with every ticked one if ticked itself; also from YAML without `id`. */
function startPress(event: PointerEvent): void {
  if (props.isRenaming || isMoving.value) return;

  pressToDrag(event, () => {
    const { entityId, kind, icon, name } = props.entry;
    // Flows, scenes and groups read it here; they take only this row, never the ticked ones
    const option = lookups.entities.find((entity) => entity.entityId === entityId);
    if (option) drag.start(option);

    return {
      kind: DRAG_KIND.entry,
      id: entityId,
      ids: studio.checkedIds.has(entityId) ? [...studio.checkedIds] : [entityId],
      look: { icon, fallback: ENTRY_KIND_ICON[kind], tone: `kind-${kind}`, name },
      onEnd: drag.end,
    };
  });
}
</script>

<style scoped>
.entry-list-row--moving {
  opacity: 0.55;
}

.entry-list-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 2px;
  padding: 0 10px 0 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
}

.entry-list-row:hover {
  background: var(--hover);
}

.entry-list-row__check {
  flex: none;
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--accent);
  cursor: pointer;
  opacity: 0.3;
}

/* Quiet until needed: clear on hover, when ticked, or while any row is ticked. */
.entry-list-row:hover .entry-list-row__check,
.entry-list-row__check:focus-visible,
.entry-list-row--checking .entry-list-row__check {
  opacity: 1;
}

.entry-list-row__check:disabled {
  cursor: default;
  opacity: 0.15;
}

.entry-list-row--checked,
.entry-list-row--checked:hover {
  background: var(--accent-soft);
}

@media (hover: none) {
  .entry-list-row__check {
    opacity: 0.6;
  }
}

.entry-list-row--active,
.entry-list-row--active:hover {
  background: var(--surface);
  border-color: var(--line-strong);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

/* Being dragged: stays as a pale placeholder, the chip at the pointer carries it. */
.entry-list-row--lifted,
.entry-list-row--lifted:hover {
  border-style: dashed;
  border-color: var(--line-strong);
  background: transparent;
  opacity: 0.38;
}

.entry-list-row--off :deep(.entry-list-row__name) {
  color: var(--muted);
}

/*
 * Cannot join the open group: pale exactly like an entity row that cannot (EntityListRow): symbol,
 * name, line below and state in the faint color, the symbol without its kind color, switch, play
 * button and labels quiet (owner, 05.12.). Still opened, dragged and switched.
 */
.entry-list-row--misfit :deep(.entry-list-row__name) {
  color: var(--faint);
}

.entry-list-row--misfit :deep(.thing-face__icon) {
  background: var(--sunken);
  color: var(--faint);
}

.entry-list-row--misfit .entry-list-row__labels {
  opacity: 0.45;
}

.entry-list-row__open {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0 8px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  text-align: left;
  cursor: pointer;
}

/* Small and quiet: the labels are extra information, the name stays the main thing. */
.entry-list-row__labels {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
  font-size: var(--font-size-11);
}

.entry-list-row__labels :deep(.label-chip) {
  padding: 0 7px;
  font-size: var(--font-size-11);
}

/* The reason is read whole: it wraps instead of ending in an ellipsis */
.entry-list-row__why {
  color: var(--warn);
  font-weight: 600;
  white-space: normal;
}

/* Looks locked but takes the click that says why */
.entry-list-row__check--blocked {
  opacity: 0.5;
  cursor: not-allowed;
}

@media (pointer: coarse) {
  .entry-list-row__open {
    padding-block: 11px;
  }
}
</style>
