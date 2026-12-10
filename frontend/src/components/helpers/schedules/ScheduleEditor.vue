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
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  toRef,
  useTemplateRef,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";

import AnchorTimeline from "@/components/common/timeline/AnchorTimeline.vue";
import type {
  TimelineDropLook,
  TimelineItem,
  TimelinePoint,
  TimelineRow,
  TimelineSign,
} from "@/components/common/timeline/timelineTypes";
import { useScheduleEditor } from "@/composables/schedules/useScheduleEditor";
import { SCHEDULE_ROW_MAX_PX, SCHEDULE_ROW_MIN_PX } from "@/constants/schedules";
import {
  dataSignature,
  dayOf,
  hasData,
  piecesOf,
  type ScheduleBlock,
} from "@/core/schedules/scheduleBlocks";
import {
  SCHEDULE_MAX_BLOCKS_PER_DAY,
  SCHEDULE_MAX_DATA_KEYS,
  SECONDS_PER_DAY,
  WEEKDAYS,
  type HaScheduleWeek,
} from "@/core/schedules/scheduleFormat";
import { useSettingsStore } from "@/stores/settingsStore";
import { secondOfWeek } from "@/utils/schedules/scheduleNow";
import {
  dataText,
  dayLong,
  dayShort,
  problemText,
  rangeText,
  startText,
  timesText,
  valueText,
} from "@/utils/schedules/scheduleText";

import ScheduleBlockPanel from "./ScheduleBlockPanel.vue";

/**
 * The week editor of a schedule helper (dummy v82): one row per day on the time line with anchors,
 * the chosen block's details beside it (below when narrow), no dialog per value. Used in the
 * settings tab and in "+ Neu → Helfer → Zeitplan". The week is HA's (`v-model`); only a real change
 * writes it back, so an opened schedule never looks edited.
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

/** The tones of blocks with extras, one per set of values (no extras: the accent). */
const TONES = ["flow-if", "flow-when", "kind-script", "kind-scene"];
/** How often the now-line moves on. */
const NOW_EVERY_MS = 30_000;
/** Rows in the dialog and on narrow screens. */
const DIALOG_ROW_PX = 48;

const { t, locale } = useI18n();
const settings = useSettingsStore();
const editor = useScheduleEditor({ scope: toRef(settings, "scheduleEditScope") });
const timeline = useTemplateRef("timeline");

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

// --- Now ------------------------------------------------------------------------------------

const now = ref(secondOfWeek(new Date(), props.timeZone));
let clock: ReturnType<typeof setInterval> | null = null;

onMounted(() => {
  clock = setInterval(() => {
    now.value = secondOfWeek(new Date(), props.timeZone);
  }, NOW_EVERY_MS);
});
onBeforeUnmount(() => {
  if (clock) clearInterval(clock);
});
watch(
  () => props.timeZone,
  (zone) => {
    now.value = secondOfWeek(new Date(), zone);
  },
);

const nowMark = computed(() => ({
  row: dayOf(now.value),
  at: now.value % SECONDS_PER_DAY,
}));

// --- What the time line draws -----------------------------------------------------------------

const rows = computed((): TimelineRow[] =>
  WEEKDAYS.map((day, index) => ({
    key: day,
    label: dayShort(t, index),
    title: dayLong(t, index),
    isCurrent: index === nowMark.value.row,
  })),
);

/** The blocks as they would be after letting go, while dragging. */
const shown = computed((): ScheduleBlock[] => {
  const drag = editor.drag.value;
  if (!drag?.isMoved) return editor.blocks.value;

  return [
    ...editor.blocks.value.map((block) => drag.preview.get(block.id) ?? block),
    ...drag.ghosts,
  ];
});

const movingIds = computed(() => {
  const drag = editor.drag.value;
  if (!drag?.isMoved) return new Set<string>();
  return new Set([...drag.preview.keys(), ...drag.ghosts.map((ghost) => ghost.id)]);
});

/** Sets of extras in the order they first appear; each gets the next tone. */
const signatures = computed(() => {
  const seen: string[] = [];
  for (const block of editor.blocks.value) {
    const signature = dataSignature(block.data);
    if (hasData(block) && !seen.includes(signature)) seen.push(signature);
  }
  return seen;
});

function toneOf(block: Pick<ScheduleBlock, "data">): Record<string, string> {
  const index = signatures.value.indexOf(dataSignature(block.data));
  if (!hasData(block) || index < 0) {
    return { "--tone": "var(--accent)", "--tone-soft": "var(--accent-soft)" };
  }
  const name = TONES[index % TONES.length];
  return { "--tone": `var(--${name})`, "--tone-soft": `var(--${name}-soft)` };
}

const items = computed((): TimelineItem[] => {
  const groupIds = new Set(editor.targets.value.map((block) => block.id));
  const isOne = settings.scheduleEditScope === "one";
  const twinIds = isOne ? new Set(editor.group.value.map((block) => block.id)) : new Set<string>();
  const isRefused = editor.drag.value?.isMoved === true && !editor.drag.value.check.isOk;

  return shown.value.map((block) => {
    const times = timesText(block);
    const values = Object.values(block.data);
    const first = values.length > 0 ? valueText({ t, locale: locale.value, value: values[0] }) : "";
    const extras = hasData(block)
      ? ` · ${dataText({ t, locale: locale.value, data: block.data })}`
      : "";
    let look: TimelineItem["look"] = "";
    if (block.id === editor.selectedId.value) look = "chosen";
    else if (groupIds.has(block.id)) look = "group";
    else if (twinIds.has(block.id)) look = "twin";

    return {
      id: block.id,
      pieces: piecesOf(block).map((piece) => ({ ...piece, row: piece.day })),
      labels: [...(first ? [`${times} · ${first}`] : []), times, startText(block)],
      tone: toneOf(block),
      look,
      isRefused: isRefused && movingIds.value.has(block.id),
      title: `${rangeText(t, block)}${extras}`,
    };
  });
});

const legend = computed(() =>
  signatures.value.map((signature) => {
    const block = editor.blocks.value.find((item) => dataSignature(item.data) === signature);
    const data = block?.data ?? {};
    return {
      key: signature,
      tone: toneOf({ data }),
      text: dataText({ t, locale: locale.value, data }),
    };
  }),
);

/** In the detail the rows grow with the window height, so the week fills the column. */
const rowHeight = computed(() =>
  props.isInDetail
    ? `clamp(${SCHEDULE_ROW_MIN_PX}px, calc((100dvh - 440px) / 7), ${SCHEDULE_ROW_MAX_PX}px)`
    : `${DIALOG_ROW_PX}px`,
);

// --- Dragging: the rows light up, the sign says what letting go does ------------------------------

const max = { blocks: SCHEDULE_MAX_BLOCKS_PER_DAY, extras: SCHEDULE_MAX_DATA_KEYS };

const drop = computed((): TimelineDropLook | null => {
  const drag = editor.drag.value;
  if (!drag?.isMoved) return null;
  const fit = new Set(
    shown.value
      .filter((block) => movingIds.value.has(block.id))
      .flatMap((block) => piecesOf(block).map((piece) => piece.day)),
  );
  return { rows: fit, under: drag.row, isOk: drag.check.isOk };
});

const sign = computed((): TimelineSign | null => {
  const drag = editor.drag.value;
  if (!drag?.isMoved) return null;
  if (!drag.check.isOk) {
    const why = problemText({
      t,
      problem: {
        code: drag.check.reason,
        ...(drag.check.reason === "overlap" ? { hit: drag.check.hit } : {}),
      },
      max,
    });
    return { text: t("schedule.drag.no", { why }), isOk: false };
  }
  if (drag.mode === "draw") {
    const first = drag.ghosts[0];
    const last = drag.ghosts[drag.ghosts.length - 1];
    if (!first || !last) return null;
    const days =
      drag.ghosts.length > 1
        ? `${dayShort(t, dayOf(first.start))}–${dayShort(t, dayOf(last.start))}`
        : dayShort(t, dayOf(first.start));
    return { text: t("schedule.drag.new", { days, times: timesText(first) }), isOk: true };
  }
  const moved = [...drag.preview.values()];
  const chosen = drag.preview.get(editor.selectedId.value ?? "") ?? moved[0];
  if (!chosen) return null;
  return {
    text: t(
      "schedule.drag.place",
      { range: rangeText(t, chosen), count: moved.length },
      moved.length,
    ),
    isOk: true,
  };
});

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
  else if (step) {
    const edge = event.shiftKey ? "end" : event.altKey ? "start" : "both";
    editor.nudge({ edge, step });
  } else if (days) editor.moveDays(days);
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
  font-size: 12px;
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
  font-size: 12px;
  line-height: 1.45;
}

@media (max-width: 700px) {
  .schedule-editor :deep(.timeline) {
    --timeline-row-height: 34px !important;
  }
}
</style>
