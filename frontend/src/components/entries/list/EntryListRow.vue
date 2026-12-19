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
      @click="isRenaming || emit('select', entry.entityId)"
    >
      <span class="entry-list-row__icon" :class="`kind-${entry.kind}`">
        <AppIcon :icon="entry.icon" :fallback="ENTRY_KIND_ICON[entry.kind]" />
      </span>
      <span class="entry-list-row__main">
        <span class="entry-list-row__name">
          <InlineNameInput
            v-if="isRenaming"
            :value="entry.name"
            :label="t('list.rename')"
            @save="(name) => emit('rename', name)"
            @cancel="emit('cancelRename')"
          />
          <span
            v-else
            class="entry-list-row__name-text"
            @dblclick.stop="entry.isInRegistry && emit('startRename')"
            >{{ entry.name }}</span
          >
          <span v-if="entry.isFavorite" class="mdi mdi-star entry-list-row__star" />
          <span
            v-if="battery.careByUser.has(entry.entityId)"
            class="mdi mdi-battery-alert-variant-outline entry-list-row__battery"
            :title="t('battery.listIcon')"
            :aria-label="t('battery.listIcon')"
          />
          <span
            v-if="blueprintTitle"
            class="mdi mdi-floor-plan entry-list-row__blueprint"
            :title="blueprintTitle"
            :aria-label="blueprintTitle"
            data-entry-blueprint
          />
          <span
            v-if="hasUnsavedChanges"
            class="entry-list-row__unsaved"
            :title="t('flow.unsaved')"
            :aria-label="t('flow.unsaved')"
          />
        </span>
        <!-- After a click on the locked tick box: why, in place of the second line (Fund 19) -->
        <span
          v-if="checkBlocked.shown.value"
          class="entry-list-row__sub entry-list-row__why"
          role="alert"
          data-blocked-reason
        >
          {{ checkBlocked.shown.value }}
        </span>
        <span v-else-if="isTechnicalDetailsVisible" class="entry-list-row__sub mono">
          {{ entry.entityId }}
        </span>
        <span v-else class="entry-list-row__sub">{{ subtitle }}</span>
        <span v-if="isLabelsVisible && entry.labels.length > 0" class="entry-list-row__labels">
          <LabelChip
            v-for="label in entry.labels"
            :key="label.labelId"
            :label="{ name: label.name, color: label.color, icon: null }"
          />
        </span>
      </span>
    </component>
    <button
      v-if="entry.isInRegistry && !isRenaming"
      class="icon-btn entry-list-row__rename"
      type="button"
      :title="t('list.rename')"
      :aria-label="t('list.rename')"
      @click="emit('startRename')"
    >
      <span class="mdi mdi-pencil-outline" />
    </button>
    <button
      v-if="canDuplicate && !isRenaming"
      class="icon-btn entry-list-row__rename"
      type="button"
      :title="t('detail.duplicate')"
      :aria-label="t('detail.duplicate')"
      :disabled="isDuplicating"
      :aria-busy="isDuplicating"
      @click="emit('duplicate')"
    >
      <span class="mdi mdi-content-copy" />
    </button>
    <RowMenuButton
      v-if="!isRenaming"
      :ctx-key="contextKey({ kind: CONTEXT_KIND.entry, id: entry.entityId })"
      :name="entry.name"
    />

    <span v-if="isMoving" class="busy-spin entry-list-row__moving" role="status" />
    <SwitchToggle
      v-if="canToggle(entry)"
      :model-value="isOn(entry)"
      :label="t('detail.switch')"
      :disabled="pendingAction !== undefined"
      @update:model-value="emit('act', entry, toggleAction(entry))"
    />
    <button
      v-else-if="supportsAction({ entry, action: ENTRY_ACTION.run })"
      class="entry-list-row__run"
      type="button"
      :aria-label="t(`detail.run.${entry.domain}`)"
      :title="t(`detail.run.${entry.domain}`)"
      :disabled="pendingAction !== undefined"
      :aria-busy="pendingAction === ENTRY_ACTION.run"
      @click="emit('act', entry, ENTRY_ACTION.run)"
    >
      <span class="mdi mdi-play" />
    </button>
    <span v-else-if="entry.state" class="entry-list-row__state">{{ stateText }}</span>
  </div>
</template>

<script setup lang="ts">
import { canDuplicate as canDuplicateEntry } from "@/utils/entries/entryActions";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import InlineNameInput from "@/components/common/InlineNameInput.vue";
import LabelChip from "@/components/labels/LabelChip.vue";
import RowMenuButton from "@/components/common/RowMenuButton.vue";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import { ENTRY_ACTION, ENTRY_KIND_ICON, STATE_OFF, type EntryAction } from "@/constants/entries";
import type { Entry } from "@/types/entry";
import { DRAG_KIND, pressToDrag, useDragSession } from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import { useMovingHint } from "@/composables/entryList/useMovingHint";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { useOpenGroup } from "@/composables/groups/useOpenGroup";
import { useCurrentStateText } from "@/composables/texts/useCurrentStateText";
import { useBatteryStore } from "@/stores/batteryStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { CONTEXT_KIND, contextKey } from "@/utils/contextMenu";
import { canToggle, isOn, supportsAction, toggleAction } from "@/utils/entries/entryActions";
import { helperTypeKey } from "@/utils/entries/helperType";
import AppIcon from "@/components/common/AppIcon.vue";

const SUBTITLE_SEPARATOR = " · ";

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
  /** The checkbox was clicked; `withShift` ticks a range. */
  check: [entityId: string, withShift: boolean];
  startRename: [];
  duplicate: [];
  rename: [name: string];
  cancelRename: [];
}>();

const { t } = useI18n();
const currentStateText = useCurrentStateText();
/** Entries that use a device with a weak or silent battery get a mark (owner, dummy Stand 1). */
const battery = useBatteryStore();
const entriesStore = useEntriesStore();
const busy = useBusyStore();
const blueprints = useBlueprintsStore();
/**
 * Made from a blueprint: a small mark; the tooltip names it and, for an own one, the version it
 * runs on ("Aus Blueprint: Bad komplett · Version 2", dummy version 73 E3 b). The version shows
 * only here, not in the line below the name.
 */
const blueprintTitle = computed(() => {
  const row = blueprints.byUser.get(props.entry.entityId);
  if (!row) return null;
  const link = t("blueprints.link", { name: row.version?.name ?? row.name });
  return row.version
    ? `${link} · ${t("blueprints.versions.number", { number: row.version.number })}`
    : link;
});
/** "Ausführen" or a switch waiting for HA (stores/entriesStore.ts). */
const pendingAction = computed(() => entriesStore.pendingActions[props.entry.entityId]);
const movingHintOf = useMovingHint();
/** Already in its new folder, the move still on its way; or an area being given (Fund 48). */
const isMoving = computed(
  () =>
    entriesStore.pendingMoves.includes(props.entry.entityId) ||
    movingHintOf(props.entry.entityId) !== null,
);
/** On its way (0.17.0, F3): not dragged or ticked again until it is there; the hint says why. */
const movingHint = computed(() => {
  if (!isMoving.value) return null;
  const path = props.entry.categoryPath;
  return (
    movingHintOf(props.entry.entityId) ??
    (path ? t("list.movingInto", { path }) : t("list.movingOut"))
  );
});
/** The tick box while it cannot tick: dimmed, a click says why in the row (Fund 19). */
const checkBlocked = useBlockedReason(
  () => movingHint.value ?? (props.entry.isInRegistry ? null : t("detail.notInRegistry")),
);

function check(event: MouseEvent): void {
  if (checkBlocked.isBlocked.value) event.preventDefault();
  checkBlocked.run(() => emit("check", props.entry.entityId, event.shiftKey));
}

/** Copies automations, scripts and storage helpers; scenes and template/group helpers not yet. */
const canDuplicate = computed(() => canDuplicateEntry(props.entry));
/** HA takes a moment for a copy; until then the button spins, also when the pointer has moved on. */
const isDuplicating = computed(() => busy.isBusy(BUSY_KEY.duplicate(props.entry.entityId)));

const isOff = computed(() => props.entry.isDisabled || props.entry.state === STATE_OFF);
const openGroup = useOpenGroup();
/** While a group is open: why this entry cannot join it (pale like an entry that is off). */
const misfitHint = computed(() =>
  props.entry.isDisabled ? null : openGroup.misfitHint(props.entry.entityId),
);
const stateText = computed(() => {
  const { entityId, state } = props.entry;

  return currentStateText({ entityId, state: state ?? "" });
});
/**
 * Without technical details: kind and area, e.g. "Automation · Terrasse"; a helper also says which
 * one ("Helfer · Zahl · Terrasse", "Helfer · Leuchten-Gruppe"), unless HomeAce has no word for it.
 */
const subtitle = computed(() => {
  const where = props.areaNote === undefined ? props.entry.area?.name : props.areaNote;
  const helperType = helperTypeKey(props.entry);
  const parts = [t(`kind.${props.entry.kind}`), helperType && t(helperType), where];

  return parts.filter(Boolean).join(SUBTITLE_SEPARATOR);
});

/** Pressed and moved: the row is dragged, with every ticked one if it is ticked itself. */
function startPress(event: PointerEvent): void {
  if (!props.entry.isInRegistry || props.isRenaming || isMoving.value) return;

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

.entry-list-row__moving {
  color: var(--muted);
}

.entry-list-row {
  display: flex;
  align-items: center;
  gap: 10px;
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

.entry-list-row--off .entry-list-row__name {
  color: var(--muted);
}

/*
 * Cannot join the open group: pale exactly like an entity row that cannot (EntityListRow): symbol,
 * name, line below and state in the faint color, the symbol without its kind color, switch, play
 * button and labels quiet (owner, 05.12.). Still opened, dragged and switched.
 */
.entry-list-row--misfit .entry-list-row__name,
.entry-list-row--misfit .entry-list-row__state {
  color: var(--faint);
}

.entry-list-row--misfit .entry-list-row__icon {
  background: var(--sunken);
  color: var(--faint);
}

.entry-list-row--misfit .switch-toggle,
.entry-list-row--misfit .entry-list-row__run,
.entry-list-row--misfit .entry-list-row__labels {
  opacity: 0.45;
}

.entry-list-row__open {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 0 9px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  text-align: left;
  cursor: pointer;
}

.entry-list-row__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  font-size: 18px;
}

.entry-list-row__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* Only the name shortens; the marks after it (favorite, battery, blueprint, unsaved) always stay. */
.entry-list-row__name {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  font-weight: 600;
  white-space: nowrap;
}

.entry-list-row__name-text {
  overflow: hidden;
  min-width: 0;
  text-overflow: ellipsis;
}

.entry-list-row__battery {
  flex: none;
  color: var(--warn);
  font-size: 15px;
}

.entry-list-row__blueprint {
  flex: none;
  color: var(--faint);
  font-size: 13px;
}

.entry-list-row__unsaved {
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-left: 4px;
  border-radius: 50%;
  background: var(--warn);
  vertical-align: middle;
}

.entry-list-row__star {
  color: var(--kind-automation);
  font-size: 13px;
}

/* Small and quiet: the labels are extra information, the name stays the main thing. */
.entry-list-row__labels {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
  font-size: 11px;
}

.entry-list-row__labels :deep(.label-chip) {
  padding: 0 7px;
  font-size: 11px;
}

/* The reason is read whole: it wraps instead of ending in an ellipsis */
.entry-list-row__sub.entry-list-row__why {
  color: var(--warn);
  font-weight: 600;
  white-space: normal;
}

/* Looks locked but takes the click that says why */
.entry-list-row__check--blocked {
  opacity: 0.5;
  cursor: not-allowed;
}

.entry-list-row__sub {
  overflow: hidden;
  color: var(--faint);
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.entry-list-row__run {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
  background: var(--surface);
  color: var(--kind-script);
  cursor: pointer;
  font-size: 16px;
}

.entry-list-row__run:hover {
  background: var(--kind-script-soft);
}

.entry-list-row__state {
  flex: none;
  max-width: 35%;
  overflow: hidden;
  color: var(--muted);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

@media (pointer: coarse) {
  .entry-list-row__open {
    padding-block: 12px;
  }

  .entry-list-row__run {
    width: 36px;
    height: 36px;
  }
}

.entry-list-row__rename {
  width: 28px;
  height: 28px;
  opacity: 0;
  font-size: 16px;
}

.entry-list-row:hover .entry-list-row__rename,
.entry-list-row__rename:focus-visible {
  opacity: 1;
}

@media (hover: none) {
  .entry-list-row__rename {
    display: none;
  }
}
</style>
