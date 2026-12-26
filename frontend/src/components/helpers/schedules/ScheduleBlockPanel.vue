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

      <ScheduleDayFields :editor="editor" :block="block" />

      <ScheduleTimeFields
        v-model:typed="typed"
        :editor="editor"
        :block="block"
        :is-dragging="isDragging"
      />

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

import type { ScheduleEditor } from "@/composables/schedules/useScheduleEditor";
import { dayOf, piecesOf } from "@/core/schedules/scheduleBlocks";
import {
  SCHEDULE_MAX_BLOCKS_PER_DAY,
  SCHEDULE_MAX_DATA_KEYS,
  SECONDS_PER_DAY,
} from "@/core/schedules/scheduleFormat";
import { shownTime } from "@/core/schedules/scheduleTime";
import { scheduleNowAt } from "@/utils/schedules/scheduleNow";
import {
  dataText,
  dayLong,
  dayShort,
  durationText,
  momentText,
  problemText,
  rangeText,
  timesText,
} from "@/utils/schedules/scheduleText";

import ScheduleDayFields from "./ScheduleDayFields.vue";
import ScheduleExtras from "./ScheduleExtras.vue";
import ScheduleTimeFields from "./ScheduleTimeFields.vue";

/**
 * The details beside the week (dummy v82): the state now, or the chosen block with its days,
 * "Ändern: Alle gewählten Tage | Nur Mo" (kept per user), Von / Bis, the extras. Days and
 * "Ändern": `ScheduleDayFields`; Von / Bis: `ScheduleTimeFields`.
 */

const props = defineProps<{
  editor: ScheduleEditor;
  isNew?: boolean;
  /** Seconds of the week now, on HA's clock. */
  now: number;
}>();

const { t, locale } = useI18n();
const max = { blocks: SCHEDULE_MAX_BLOCKS_PER_DAY, extras: SCHEDULE_MAX_DATA_KEYS };

/** Von / Bis typed and not applied yet (`ScheduleTimeFields`); a new choice starts empty. */
const typed = ref<Partial<Record<"start" | "end", string>>>({});

watch(
  () => props.editor.selectedId.value,
  () => {
    typed.value = {};
  },
);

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

const deleteTitle = computed(() => {
  const count = props.editor.targets.value.length;
  return count > 1
    ? t("schedule.panel.deleteDays", { count }, count)
    : `${t("schedule.panel.delete")} · ${t("schedule.panel.deleteKey")}`;
});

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
  font-size: var(--font-size-13);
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
  font: 700 var(--font-size-15)/1.25 var(--font-display);
}

.schedule-panel__faint {
  color: var(--faint);
  font-size: var(--font-size-12-5);
  line-height: 1.45;
}

.schedule-panel p.schedule-panel__faint {
  font-size: var(--font-size-12-5);
}

.schedule-panel__problem {
  color: var(--err);
}

.schedule-panel p.schedule-panel__problem {
  font-size: var(--font-size-12-5);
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
  font-size: var(--font-size-12-5);
}
</style>
