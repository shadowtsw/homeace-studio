<template>
  <div class="schedule-editor" :class="{ 'schedule-editor--detail': isInDetail }">
    <div class="schedule-editor__wrap">
      <div class="schedule-editor__week">
        <AnchorTimeline
          ref="timeline"
          :rows="rows"
          :items="items"
          :span="SECONDS_PER_DAY"
          :now="nowMark"
          :now-title="t('schedule.now')"
          :drop="drop"
          :sign="sign"
          :style="{ '--timeline-row-height': rowHeight }"
          @press="onPress"
          @move="editor.move"
          @release="onRelease"
          @cancel="editor.cancel"
          @key="onKey"
          @focus-item="onFocusItem"
        />
        <div v-if="legend.length > 0" class="schedule-editor__legend">
          <span v-for="entry in legend" :key="entry.key" :style="entry.tone">
            <i aria-hidden="true" />{{ entry.text }}
          </span>
        </div>
        <p class="schedule-editor__hint">{{ t("schedule.hint") }}</p>
      </div>

      <ScheduleBlockPanel :editor="editor" :is-new="isNew" :now="now" @focus-block="focusBlock" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, toRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import AnchorTimeline from "@/components/common/timeline/AnchorTimeline.vue";
import type { TimelinePoint } from "@/components/common/timeline/timelineTypes";
import { useScheduleEditor } from "@/composables/schedules/useScheduleEditor";
import { useScheduleNow } from "@/composables/schedules/useScheduleNow";
import { useScheduleTimeline } from "@/composables/schedules/useScheduleTimeline";
import { SCHEDULE_ROW_MAX_PX, SCHEDULE_ROW_MIN_PX } from "@/constants/schedules";
import { SECONDS_PER_DAY, type HaScheduleWeek } from "@/core/schedules/scheduleFormat";
import { useSettingsStore } from "@/stores/settingsStore";

import ScheduleBlockPanel from "./ScheduleBlockPanel.vue";

/**
 * The week editor of a schedule helper (dummy v82): one row per day on the time line with anchors,
 * the chosen block's details beside it (below when narrow), no dialog per value. Used in the
 * settings tab and in "+ Neu → Helfer → Zeitplan". The week is HA's (`v-model`); only a real change
 * writes it back, so an opened schedule never looks edited. What the time line draws:
 * `useScheduleTimeline`; the now-line: `useScheduleNow`.
 */

const week = defineModel<HaScheduleWeek>({ required: true });

const props = defineProps<{
  /** HA's time zone: "now" on HA's clock. Without one, the browser's. */
  timeZone?: string | null;
  /** In the settings tab the rows grow with the window; in the dialog they keep one height. */
  isInDetail?: boolean;
  /** In "+ Neu": the panel says "Wochenplan" and no state. */
  isNew?: boolean;
}>();

/** Rows in the dialog and on narrow screens. */
const DIALOG_ROW_PX = 48;

const { t } = useI18n();
const settings = useSettingsStore();
const scope = toRef(settings, "scheduleEditScope");
const editor = useScheduleEditor({ scope });
const timeline = useTemplateRef("timeline");
const { now, nowMark } = useScheduleNow(() => props.timeZone);
const { rows, items, legend, drop, sign } = useScheduleTimeline({
  editor,
  nowRow: computed(() => nowMark.value.row),
  scope,
});

// --- HA's week in and out ---------------------------------------------------------------------

/** The week last read or written, so the echo of our own change does not reload (and unchoose). */
let known = "";

watch(
  week,
  (value) => {
    const text = JSON.stringify(value);
    if (text === known) return;
    known = text;
    editor.load(value);
  },
  { immediate: true, deep: true },
);

watch(editor.week, (value) => {
  const text = JSON.stringify(value);
  if (text === known) return;
  known = text;
  week.value = value;
});

/** In the detail the rows grow with the window height, so the week fills the column. */
const rowHeight = computed(() =>
  props.isInDetail
    ? `clamp(${SCHEDULE_ROW_MIN_PX}px, calc((100dvh - 440px) / 7), ${SCHEDULE_ROW_MAX_PX}px)`
    : `${DIALOG_ROW_PX}px`,
);

// --- Gestures ---------------------------------------------------------------------------------

function onPress({
  id,
  edge,
  point,
}: {
  id: string | null;
  edge?: "start" | "end";
  point: TimelinePoint;
}): void {
  editor.press({ id, ...(edge ? { edge } : {}), point });
}

function onRelease(): void {
  editor.release();
  focusBlock();
}

function onFocusItem(id: string): void {
  if (editor.drag.value) return;
  if (!editor.targets.value.some((block) => block.id === id)) editor.select(id);
}

/** Arrows: 15 minutes (Shift: the end, Alt: the start), up and down: a day; Del deletes. */
function onKey({ id, event }: { id: string; event: KeyboardEvent }): void {
  if (editor.selectedId.value !== id) editor.select(id);
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  const days = { ArrowUp: -1, ArrowDown: 1 }[event.key];

  if (event.key === "Delete" || event.key === "Backspace") editor.removeSelected();
  else if (event.key === "Escape") editor.select(null);
  else if (step !== undefined) {
    let edge: "start" | "end" | "both" = "both";
    if (event.shiftKey) edge = "end";
    else if (event.altKey) edge = "start";
    editor.nudge({ edge, step });
  } else if (days !== undefined) editor.moveDays(days);
  else return;

  // Only the choice ends, never the dialog around it
  event.preventDefault();
  event.stopPropagation();
  focusBlock();
}

/** The chosen block keeps the focus when it moves to another row. */
function focusBlock(): void {
  const id = editor.selectedId.value;
  if (id) void nextTick(() => timeline.value?.focusItem(id));
}
</script>

<style scoped>
.schedule-editor {
  container-type: inline-size;
  min-width: 0;
}

.schedule-editor__wrap {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
}

/* Wide enough: the details beside the week (SCHEDULE_SIDE_PANEL_MIN_PX) */
@container (min-width: 600px) {
  .schedule-editor__wrap {
    grid-template-columns: minmax(0, 1fr) 290px;
    align-items: stretch;
  }
}

.schedule-editor__week {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.schedule-editor__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: 6px;
  color: var(--muted);
  font-size: var(--font-size-12);
}

.schedule-editor__legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.schedule-editor__legend i {
  width: 14px;
  height: 10px;
  border: 1px solid var(--tone);
  border-radius: 3px;
  background: var(--tone-soft);
}

.schedule-editor__hint {
  margin: 4px 0 0;
  color: var(--faint);
  font-size: var(--font-size-12);
  line-height: 1.45;
}

@media (max-width: 700px) {
  .schedule-editor :deep(.timeline) {
    --timeline-row-height: 34px !important;
  }
}
</style>
