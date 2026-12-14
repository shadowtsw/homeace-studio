<template>
  <!-- A div, not a button: it holds a checkbox and the "⋮" button. -->
  <div
    role="button"
    tabindex="0"
    class="entity-list-row"
    :class="{
      'entity-list-row--pressed': isPressed,
      'entity-list-row--checked': isChecked,
      'entity-list-row--checking': isCheckActive,
      'entity-list-row--active': isSelected,
      'entity-list-row--disabled': entity.isDisabled,
      'entity-list-row--misfit': misfitHint !== null,
      'entity-list-row--lifted': session.lifted.value.has(entity.entityId),
      'entity-list-row--moving': movingHint !== null,
    }"
    :data-plain-entity-id="entity.entityId"
    :data-ctx="ctxKey"
    :aria-current="isSelected ? 'true' : undefined"
    :title="rowHint"
    @pointerdown="press"
    @pointerup="release"
    @pointercancel="release"
    @pointerleave="release"
    @dragstart.prevent
    @click="emit('select', entity.entityId)"
    @keydown.enter.prevent="emit('select', entity.entityId)"
    @keydown.space.prevent="emit('select', entity.entityId)"
  >
    <!-- Its own click: ticking never opens the details -->
    <input
      class="entity-list-row__check"
      type="checkbox"
      draggable="false"
      :checked="isChecked"
      :class="{ 'entity-list-row__check--blocked': checkBlocked.isBlocked.value }"
      :aria-disabled="checkBlocked.isBlocked.value || undefined"
      :aria-label="t('list.check', { name: entity.shortName })"
      :title="checkBlocked.reason.value ?? t('list.checkHint')"
      @click.stop="check"
      @pointerdown.stop
      @keydown.enter.stop
      @keydown.space.stop
    />
    <span class="entity-list-row__icon">
      <span class="mdi" :class="DOMAIN_ICON[entity.domain] ?? FALLBACK_DOMAIN_ICON" />
    </span>
    <span class="entity-list-row__main">
      <span class="entity-list-row__name">
        <span class="entity-list-row__name-text">{{ entity.shortName }}</span>
        <span v-if="entity.isDisabled" class="entity-list-row__badge">
          {{ t("entityRow.disabled") }}
        </span>
        <!-- Pale like every row that cannot join; the sign says why this one (0.16.3, Dummy 83) -->
        <span v-else-if="isMember" class="entity-list-row__badge">
          {{ t("entityRow.member") }}
        </span>
        <span
          v-if="entity.isHidden"
          class="mdi mdi-eye-off-outline entity-list-row__mark"
          :title="t('entityRow.hidden')"
          :aria-label="t('entityRow.hidden')"
        />
        <span
          v-if="isFavorite"
          class="mdi mdi-star entity-list-row__star"
          :title="t('entityRow.favorite')"
          :aria-label="t('entityRow.favorite')"
        />
      </span>
      <!-- After a click on the locked tick box: why, in place of the second line (Fund 19) -->
      <span
        v-if="checkBlocked.shown.value"
        class="entity-list-row__sub entity-list-row__why"
        role="alert"
        data-blocked-reason
      >
        {{ checkBlocked.shown.value }}
      </span>
      <span v-else-if="isTechnicalDetailsVisible" class="entity-list-row__sub mono">
        {{ entity.entityId }}
      </span>
      <span v-else class="entity-list-row__sub">{{ subtitle }}</span>
    </span>
    <span v-if="!entity.isDisabled" class="entity-list-row__state">{{ stateText }}</span>
    <span v-if="movingHint" class="busy-spin entity-list-row__moving" role="status" />
    <RowMenuButton :ctx-key="ctxKey" :name="entity.shortName" />
    <span
      v-if="!entity.isDisabled"
      class="mdi mdi-drag-vertical entity-list-row__grip"
      aria-hidden="true"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import RowMenuButton from "@/components/common/RowMenuButton.vue";
import { DOMAIN_ICON, FALLBACK_DOMAIN_ICON } from "@/constants/domainIcons";
import type { EntityOption } from "@/types/editor";
import { DRAG_KIND, pressToDrag, useDragSession } from "@/composables/dragDrop/useDragSession";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import { useMovingHint } from "@/composables/entryList/useMovingHint";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { useOpenGroup } from "@/composables/groups/useOpenGroup";
import { useCurrentStateText } from "@/composables/texts/useCurrentStateText";
import { useStudioStore } from "@/stores/studioStore";
import { CONTEXT_KIND, contextKey } from "@/utils/contextMenu";

const props = defineProps<{
  entity: EntityOption;
  isTechnicalDetailsVisible: boolean;
  /** In the area view the area is the list itself, so the row leaves it out. */
  isAreaShown: boolean;
  isChecked: boolean;
  /** Some entity is ticked: the boxes stay visible, not only on hover. */
  isCheckActive: boolean;
  /** Its details are open. */
  isSelected: boolean;
  /** Marked as favorite in HomeAce Studio. */
  isFavorite: boolean;
}>();

const emit = defineEmits<{
  /** A click (or tap): its details open. */
  select: [entityId: string];
  /** Its box was clicked; with Shift, everything from the last clicked box to here. */
  check: [entityId: string, withShift: boolean];
}>();

const { t } = useI18n();
const currentStateText = useCurrentStateText();
const drag = usePlainEntityDrag();
const session = useDragSession();
const studio = useStudioStore();
const openGroup = useOpenGroup();
const movingHintOf = useMovingHint();
/** On its way into a folder (0.17.0): faded with a spinner, not dragged or ticked, the hint says why. */
const movingHint = computed(() => movingHintOf(props.entity.entityId));
/** The tick box while it cannot tick: dimmed, a click says why in the row (Fund 19). */
const checkBlocked = useBlockedReason(
  () => movingHint.value ?? (props.entity.isInRegistry ? null : t("entityRow.hintNoFolder")),
);

function check(event: MouseEvent): void {
  if (checkBlocked.isBlocked.value) event.preventDefault();
  checkBlocked.run(() => emit("check", props.entity.entityId, event.shiftKey));
}
/**
 * The closed hand while the mouse button is down. Not `:active`: Chromium keeps that state after a
 * drag that ends without a drop (or back on the row), so the closed hand would stay.
 */
const isPressed = ref(false);

const subtitle = computed(() =>
  [props.entity.deviceName, props.isAreaShown ? props.entity.areaName : null]
    .filter(Boolean)
    .join(" · "),
);
const stateText = computed(() => currentStateText(props.entity));
/** While a group is open: why this entity cannot join it (pale row); disabled ones stay as they are. */
const misfitHint = computed(() =>
  props.entity.isDisabled ? null : openGroup.misfitHint(props.entity.entityId),
);
/** Already in the open group: the sign "Mitglied" next to the name. */
const isMember = computed(() => openGroup.misfitOf(props.entity.entityId) === "already");
const rowHint = computed(() => {
  if (movingHint.value) return movingHint.value;
  if (props.entity.isDisabled) return t("entityRow.hintDisabled");
  if (misfitHint.value) return misfitHint.value;
  return props.entity.isInRegistry ? t("entityRow.hint") : t("entityRow.hintNoFolder");
});

/** Its context menu (right click, long press, "⋮", menu key): useStudioContextMenu builds it. */
const ctxKey = computed(() => contextKey({ kind: CONTEXT_KIND.entity, id: props.entity.entityId }));

function press(event: PointerEvent): void {
  if (event.pointerType === "mouse" && event.button === 0) isPressed.value = true;
  if (movingHint.value) return;

  // Pressed and moved: dragged, with every ticked one if it is ticked itself. A disabled one too
  // (0.17.0, Fund 8): folders take it, flows, scenes and groups say in grey why not.
  pressToDrag(event, () => {
    release();
    const { entityId, domain, shortName } = props.entity;
    // Flows, scenes and groups read it here; they take only this row, never the ticked ones
    drag.start(props.entity);

    return {
      kind: DRAG_KIND.entity,
      id: entityId,
      ids: studio.checkedEntityIds.has(entityId) ? [...studio.checkedEntityIds] : [entityId],
      look: {
        icon: null,
        fallback: DOMAIN_ICON[domain] ?? FALLBACK_DOMAIN_ICON,
        tone: "",
        name: shortName,
      },
      onEnd: drag.end,
    };
  });
}

function release(): void {
  isPressed.value = false;
}
</script>

<style scoped>
/* On its way into a folder: like a moved entry row (EntryListRow), faded with a small spinner. */
.entity-list-row--moving {
  opacity: 0.55;
  cursor: progress;
}

.entity-list-row__moving {
  color: var(--muted);
}

/* Lighter than an entry row: no quick actions; it is something to sort, tick or drag. */
.entity-list-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 6px 10px 6px 12px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: none;
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: grab;
}

.entity-list-row:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.entity-list-row:hover {
  background: var(--hover);
}

.entity-list-row--pressed {
  cursor: grabbing;
}

/* Like the open entry row */
.entity-list-row--active,
.entity-list-row--active:hover {
  border-color: var(--line-strong);
  background: var(--surface);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

/* Disabled: HA does not load it, so it cannot go into a flow; grey, never dragged. */
.entity-list-row--disabled {
  cursor: pointer;
}

.entity-list-row--disabled .entity-list-row__name-text,
.entity-list-row--disabled .entity-list-row__icon,
/* Cannot join the open group: pale like disabled, but still opened and dragged (the sign says why) */
.entity-list-row--misfit .entity-list-row__name-text,
.entity-list-row--misfit .entity-list-row__icon,
.entity-list-row--misfit .entity-list-row__state {
  color: var(--faint);
}

/* Looks locked but takes the click that says why (Fund 19) */
.entity-list-row__check--blocked {
  opacity: 0.5;
  cursor: not-allowed;
}

/* The reason is read whole: it wraps instead of ending in an ellipsis */
.entity-list-row__sub.entity-list-row__why {
  color: var(--warn);
  font-weight: 600;
  white-space: normal;
}

.entity-list-row__badge {
  flex: none;
  padding: 0 6px;
  border-radius: 6px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
}

.entity-list-row__mark {
  flex: none;
  color: var(--faint);
  font-size: 13px;
}

.entity-list-row__star {
  flex: none;
  color: var(--kind-automation);
  font-size: 13px;
}

.entity-list-row__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 16px;
}

.entity-list-row__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* Only the name shortens; the marks after it stay visible. */
.entity-list-row__name {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
}

.entity-list-row__name-text {
  overflow: hidden;
  min-width: 0;
  text-overflow: ellipsis;
}

.entity-list-row__sub {
  overflow: hidden;
  color: var(--faint);
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.entity-list-row__state {
  flex: none;
  max-width: 35%;
  overflow: hidden;
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.entity-list-row__grip {
  color: var(--faint);
  opacity: 0;
  transition: opacity 0.12s;
}

.entity-list-row:hover .entity-list-row__grip {
  opacity: 1;
}

/* Phones: the state gives way to the name */
@media (max-width: 820px) {
  .entity-list-row__state {
    display: none;
  }
}

@media (hover: none) {
  .entity-list-row {
    cursor: pointer;
  }

  .entity-list-row__grip {
    display: none;
  }
}

.entity-list-row--checked,
.entity-list-row--checked:hover {
  background: var(--accent-soft);
}

/* Being dragged: stays as a pale placeholder, the chip at the pointer carries it. */
.entity-list-row--lifted,
.entity-list-row--lifted:hover {
  border-style: dashed;
  border-color: var(--line-strong);
  background: transparent;
  opacity: 0.38;
}

/* Like the boxes of entry rows: faint until hovered or something is ticked */
.entity-list-row__check {
  flex: none;
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--accent);
  cursor: pointer;
  opacity: 0.3;
}

.entity-list-row:hover .entity-list-row__check,
.entity-list-row__check:focus-visible,
.entity-list-row--checking .entity-list-row__check {
  opacity: 1;
}

.entity-list-row__check:disabled {
  cursor: default;
  opacity: 0.15;
}

@media (pointer: coarse) {
  .entity-list-row__check {
    opacity: 0.6;
  }
}
</style>
