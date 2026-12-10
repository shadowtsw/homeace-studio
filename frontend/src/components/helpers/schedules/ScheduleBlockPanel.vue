<template>
  <div class="schedule-panel" data-schedule-panel>
    <!-- Drawing a new block: what letting go makes -->
    <template v-if="drawing">
      <div class="schedule-panel__head">
        <h4>{{ t("schedule.panel.newBlock") }}</h4>
      </div>
      <p class="schedule-panel__sum">
        <b>{{ timesText(drawing.first) }}</b> ·
        {{ durationText(t, drawing.first.end - drawing.first.start) }}
      </p>
      <p>{{ drawing.where }}</p>
      <p v-if="drawing.why" class="schedule-panel__problem">{{ drawing.why }}</p>
    </template>

    <!-- Nothing chosen: the state now and how to start -->
    <template v-else-if="!block">
      <div class="schedule-panel__head">
        <h4>{{ isNew ? t("schedule.panel.week") : t("schedule.panel.schedule") }}</h4>
      </div>
      <template v-if="!isNew">
        <p data-schedule-state>{{ stateText }}</p>
        <p v-if="runningData" class="schedule-panel__faint">
          {{ t("schedule.state.values", { values: runningData }) }}
        </p>
      </template>
      <p v-if="problem" class="schedule-panel__problem" role="alert">{{ problem }}</p>
      <p class="schedule-panel__faint">
        {{
          editor.blocks.value.length > 0
            ? t("schedule.panel.clickBlock")
            : t("schedule.panel.empty")
        }}
      </p>
      <p class="schedule-panel__faint">{{ t("schedule.panel.draw") }}</p>
    </template>

    <!-- A chosen block -->
    <template v-else>
      <div class="schedule-panel__head">
        <h4>{{ t("schedule.panel.block") }}</h4>
        <button
          class="icon-btn"
          type="button"
          data-schedule-delete
          :aria-label="t('schedule.panel.delete')"
          :title="deleteTitle"
          @click="editor.removeSelected()"
        >
          <span class="mdi mdi-delete-outline" />
        </button>
      </div>

      <FormField :label="t('schedule.panel.days')" :hint="dayHint" is-group>
        <div class="schedule-panel__days">
          <button
            v-for="chip in dayChips"
            :key="chip.day"
            type="button"
            class="schedule-panel__day"
            :class="`schedule-panel__day--${chip.state}`"
            :aria-pressed="chip.state === 'on'"
            :aria-disabled="chip.state === 'blocked' || undefined"
            :title="chip.title"
            :data-schedule-day="chip.day"
            @click="editor.toggleDay(chip.day)"
          >
            {{ chip.label }}
          </button>
        </div>
        <small v-if="paleText" class="schedule-panel__pale">{{ paleText }}</small>
      </FormField>

      <FormField :label="t('schedule.scope.label')" :hint="scopeHint" is-group>
        <SegmentedControl
          v-model="settings.scheduleEditScope"
          class="schedule-panel__scope"
          :options="scopeOptions"
          :label="t('schedule.scope.label')"
        />
      </FormField>

      <div class="schedule-panel__times">
        <FormField
          v-for="edge in EDGES"
          :key="edge"
          v-slot="{ field }"
          :label="edge === 'start' ? t('schedule.panel.from') : t('schedule.panel.to')"
        >
          <div class="schedule-panel__time">
            <button
              class="schedule-panel__step"
              type="button"
              :aria-label="t(`schedule.panel.earlier.${edge}`)"
              @click="editor.stepTime(edge, -1)"
            >
              −
            </button>
            <span class="schedule-panel__day-tag">{{ dayTagOf(edge) }}</span>
            <input
              v-bind="field"
              class="field-input schedule-panel__time-input"
              :class="{ 'is-invalid': editor.problem.value?.field === edge }"
              :value="typed[edge] ?? timeOf(edge)"
              :readonly="isDragging"
              inputmode="numeric"
              autocomplete="off"
              :data-schedule-time="edge"
              @input="typed[edge] = ($event.target as HTMLInputElement).value"
              @change="applyTime(edge)"
              @keydown.enter.prevent="applyTime(edge)"
            />
            <button
              class="schedule-panel__step"
              type="button"
              :aria-label="t(`schedule.panel.later.${edge}`)"
              @click="editor.stepTime(edge, 1)"
            >
              +
            </button>
          </div>
        </FormField>
      </div>

      <p class="schedule-panel__sum">
        <b>{{ rangeText(t, block) }}</b> · {{ durationText(t, block.end - block.start) }}
      </p>
      <p v-if="problem" class="schedule-panel__problem" role="alert">{{ problem }}</p>
      <small v-else class="schedule-panel__faint">{{ t("schedule.panel.overMidnight") }}</small>
      <p v-if="haParts.length > 1" class="schedule-panel__ha">
        <span class="mdi mdi-information-outline" aria-hidden="true" />
        <span>{{
          t("schedule.panel.haParts", { count: haParts.length, parts: haPartsText }, haParts.length)
        }}</span>
      </p>

      <ScheduleExtras :editor="editor" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import SegmentedControl from "@/components/common/SegmentedControl.vue";
import type { ScheduleEditor } from "@/composables/schedules/useScheduleEditor";
import { SCHEDULE_EDIT_SCOPE, type ScheduleEditScope } from "@/constants/schedules";
import { dayOf, endDayOf, piecesOf } from "@/core/schedules/scheduleBlocks";
import {
  SCHEDULE_MAX_BLOCKS_PER_DAY,
  SCHEDULE_MAX_DATA_KEYS,
  SECONDS_PER_DAY,
  WEEKDAYS,
} from "@/core/schedules/scheduleFormat";
import { parseTypedTime, shownTime } from "@/core/schedules/scheduleTime";
import { useSettingsStore } from "@/stores/settingsStore";
import type { SegmentedOption } from "@/types/segmented";
import { scheduleNowAt } from "@/utils/schedules/scheduleNow";
import {
  dataText,
  dayLong,
  dayShort,
  durationText,
  endText,
  momentText,
  problemText,
  rangeText,
  startText,
  timesText,
} from "@/utils/schedules/scheduleText";

import ScheduleExtras from "./ScheduleExtras.vue";

/**
 * The details beside the week (dummy v82): the state now, or the chosen block with its days,
 * "Ändern: Alle gewählten Tage | Nur Mo" (kept per user), Von / Bis, the extras.
 */

const props = defineProps<{
  editor: ScheduleEditor;
  isNew?: boolean;
  /** Seconds of the week now, on HA's clock. */
  now: number;
}>();

const EDGES = ["start", "end"] as const;
type Edge = (typeof EDGES)[number];

const { t, locale } = useI18n();
const settings = useSettingsStore();
const max = { blocks: SCHEDULE_MAX_BLOCKS_PER_DAY, extras: SCHEDULE_MAX_DATA_KEYS };

const isDragging = computed(() => props.editor.drag.value?.isMoved === true);

/** The chosen block, where it would be while dragging. */
const block = computed(() => {
  const chosen = props.editor.selected.value;
  const drag = props.editor.drag.value;
  if (!chosen) return null;
  return drag?.isMoved ? (drag.preview.get(chosen.id) ?? chosen) : chosen;
});

const drawing = computed(() => {
  const drag = props.editor.drag.value;
  const first = drag?.ghosts[0];
  if (!drag?.isMoved || drag.mode !== "draw" || !first) return null;
  const where =
    drag.ghosts.length > 1
      ? t(
          "schedule.panel.onDays",
          {
            count: drag.ghosts.length,
            days: drag.ghosts.map((ghost) => dayShort(t, dayOf(ghost.start))).join(", "),
          },
          drag.ghosts.length,
        )
      : t("schedule.panel.onDay", { day: dayLong(t, dayOf(first.start)) });
  const check = drag.check;
  const why = check.isOk
    ? ""
    : problemText({
        t,
        problem: { code: check.reason, ...(check.reason === "overlap" ? { hit: check.hit } : {}) },
        max,
      });
  return { first, where, why };
});

/** A problem of the last edit, or why the dragged block cannot be let go here. */
const problem = computed(() => {
  const drag = props.editor.drag.value;
  if (drag?.isMoved && !drag.check.isOk) {
    return problemText({
      t,
      problem: {
        code: drag.check.reason,
        ...(drag.check.reason === "overlap" ? { hit: drag.check.hit } : {}),
      },
      max,
    });
  }
  const current = props.editor.problem.value;
  return current ? problemText({ t, problem: current, max }) : "";
});

// --- The state now (nothing chosen) -------------------------------------------------------------

const nowState = computed(() => scheduleNowAt(props.editor.blocks.value, props.now));

const stateText = computed(() => {
  const state = nowState.value;
  if (state.isOn) return t("schedule.state.on", { until: momentText(t, state.until, true) });
  if (state.until === null) return t("schedule.state.never");
  return t("schedule.state.off", { from: momentText(t, state.until) });
});

const runningData = computed(() => {
  const state = nowState.value;
  if (!state.isOn || Object.keys(state.block.data).length === 0) return "";
  return dataText({ t, locale: locale.value, data: state.block.data });
});

// --- Days and "Ändern" ----------------------------------------------------------------------------

const isOne = computed(() => settings.scheduleEditScope === SCHEDULE_EDIT_SCOPE.one);

const dayChips = computed(() =>
  WEEKDAYS.map((_, day) => {
    const state = props.editor.dayState(day);
    const name = dayShort(t, day);
    const targets = props.editor.targets.value.length;
    let title = t("schedule.dayChip.free", { day: dayLong(t, day) });
    if (state === "on") {
      if (targets > 1) title = t("schedule.dayChip.takeOut", { day: name });
      else if (isOne.value && props.editor.group.value.length > 1) {
        title = t("schedule.dayChip.chosen", { day: name });
      } else title = t("schedule.dayChip.only");
    } else if (state === "twin") title = t("schedule.dayChip.twin", { day: name });
    else if (state === "blocked") title = t("schedule.dayChip.blocked", { day: name });
    return { day, state, label: name, title };
  }),
);

/** Why days are pale: one line, or "nowhere else free" when every other day is. */
const paleText = computed(() => {
  const pale = dayChips.value.filter((chip) => chip.state === "blocked");
  if (pale.length === 0) return "";
  const taken = dayChips.value.filter((chip) => chip.state === "on" || chip.state === "twin");
  if (pale.length + taken.length === WEEKDAYS.length) return t("schedule.dayChip.nowhereFree");
  return t("schedule.dayChip.pale", { days: pale.map((chip) => chip.label).join(", ") });
});

const dayHint = computed(() =>
  isOne.value ? t("schedule.dayChip.hintOne") : t("schedule.dayChip.hintAll"),
);

const scopeOptions = computed((): SegmentedOption<ScheduleEditScope>[] => [
  { value: SCHEDULE_EDIT_SCOPE.all, label: t("schedule.scope.all") },
  {
    value: SCHEDULE_EDIT_SCOPE.one,
    label: t("schedule.scope.one", { day: dayShort(t, dayOf(block.value?.start ?? 0)) }),
  },
]);

const scopeHint = computed(() =>
  isOne.value ? t("schedule.scope.hintOne") : t("schedule.scope.hintAll"),
);

const deleteTitle = computed(() => {
  const count = props.editor.targets.value.length;
  return count > 1
    ? t("schedule.panel.deleteDays", { count }, count)
    : `${t("schedule.panel.delete")} · ${t("schedule.panel.deleteKey")}`;
});

// --- Von / Bis ----------------------------------------------------------------------------------

/** What the user typed and has not applied yet; it stays while it is wrong. */
const typed = ref<Partial<Record<Edge, string>>>({});

watch(
  () => props.editor.selectedId.value,
  () => {
    typed.value = {};
  },
);

function timeOf(edge: Edge): string {
  const current = block.value;
  if (!current) return "";
  return edge === "start" ? startText(current) : endText(current);
}

function dayTagOf(edge: Edge): string {
  const current = block.value;
  if (!current) return "";
  return dayShort(t, edge === "start" ? dayOf(current.start) : endDayOf(current));
}

function applyTime(edge: Edge): void {
  const text = typed.value[edge];
  if (text === undefined) return;
  props.editor.setTime(edge, parseTypedTime(text, edge === "end"));
  if (props.editor.problem.value?.field !== edge) {
    typed.value = Object.fromEntries(Object.entries(typed.value).filter(([key]) => key !== edge));
  }
}

// --- How HA stores it ---------------------------------------------------------------------------

const haParts = computed(() => (block.value ? piecesOf(block.value) : []));

const haPartsText = computed(() =>
  haParts.value
    .map((piece) => {
      const to = piece.to === SECONDS_PER_DAY ? "24:00" : shownTime(piece.to);
      return `${dayShort(t, piece.day)} ${shownTime(piece.from)}–${to}`;
    })
    .join(t("schedule.panel.and")),
);
</script>

<style scoped>
.schedule-panel {
  display: grid;
  gap: 12px;
  align-content: start;
  min-width: 0;
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}

.schedule-panel p {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
}

.schedule-panel__head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.schedule-panel__head h4 {
  flex: 1;
  margin: 0;
  font: 700 15px/1.25 var(--font-display);
}

.schedule-panel__faint {
  color: var(--faint);
  font-size: 12.5px;
  line-height: 1.45;
}

.schedule-panel p.schedule-panel__faint {
  font-size: 12.5px;
}

.schedule-panel__problem {
  color: var(--err);
}

.schedule-panel p.schedule-panel__problem {
  font-size: 12.5px;
}

.schedule-panel__days {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.schedule-panel__day {
  min-width: 32px;
  height: 30px;
  padding: 0 6px;
  border: 1px solid var(--line-strong);
  border-radius: 7px;
  background: var(--surface-2);
  color: var(--muted);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.schedule-panel__day--on {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--fg);
}

/* "Nur …": the same time as a block of its own there; a click chooses it */
.schedule-panel__day--twin {
  border: 1.5px dashed var(--accent);
  color: var(--fg);
}

.schedule-panel__day--blocked {
  opacity: 0.45;
  cursor: not-allowed;
}

.schedule-panel__pale {
  color: var(--muted);
  font-size: 12px;
}

.schedule-panel__scope {
  justify-self: start;
}

.schedule-panel__times {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.schedule-panel__time {
  display: flex;
  align-items: center;
  gap: 5px;
}

.schedule-panel__time-input {
  width: 100%;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}

.schedule-panel__time-input.is-invalid {
  border-color: var(--err);
  box-shadow: 0 0 0 1px var(--err);
}

.schedule-panel__day-tag {
  flex: none;
  min-width: 22px;
  color: var(--muted);
  font-size: 12.5px;
  font-weight: 700;
}

/* −/+ only where dragging is fiddly: the details below the week */
.schedule-panel__step {
  display: none;
  flex: none;
  width: 30px;
  height: 34px;
  border: 1px solid var(--line-strong);
  border-radius: 7px;
  background: var(--surface-2);
  color: var(--fg);
  font-weight: 700;
  cursor: pointer;
}

@container (max-width: 599px) {
  .schedule-panel__step {
    display: inline-grid;
    place-items: center;
  }
}

.schedule-panel__sum {
  font-variant-numeric: tabular-nums;
}

.schedule-panel__ha {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: var(--muted);
}

.schedule-panel p.schedule-panel__ha {
  font-size: 12.5px;
}
</style>
