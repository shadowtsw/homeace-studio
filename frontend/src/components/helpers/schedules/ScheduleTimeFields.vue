<template>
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
          @input="type(edge, ($event.target as HTMLInputElement).value)"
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
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import type { ScheduleEditor } from "@/composables/schedules/useScheduleEditor";
import { dayOf, endDayOf, type ScheduleBlock } from "@/core/schedules/scheduleBlocks";
import { parseTypedTime } from "@/core/schedules/scheduleTime";
import { dayShort, endText, startText } from "@/utils/schedules/scheduleText";

/**
 * "Von" and "Bis" of the chosen block in the schedule panel: typed times (applied on Enter or when
 * the field is left), −/+ where dragging is fiddly, and the day each edge falls on. Part of
 * `ScheduleBlockPanel`, with its class names.
 */
const props = defineProps<{
  editor: ScheduleEditor;
  /** The chosen block, where it would be while dragging. */
  block: ScheduleBlock;
  isDragging: boolean;
}>();

const EDGES = ["start", "end"] as const;
type Edge = (typeof EDGES)[number];

/**
 * What the user typed and has not applied yet; it stays while it is wrong. The panel keeps it, so
 * it survives the fields leaving the page while a block is drawn.
 */
const typed = defineModel<Partial<Record<Edge, string>>>("typed", { required: true });

const { t } = useI18n();

function type(edge: Edge, text: string): void {
  typed.value = { ...typed.value, [edge]: text };
}

function timeOf(edge: Edge): string {
  return edge === "start" ? startText(props.block) : endText(props.block);
}

function dayTagOf(edge: Edge): string {
  return dayShort(t, edge === "start" ? dayOf(props.block.start) : endDayOf(props.block));
}

function applyTime(edge: Edge): void {
  const text = typed.value[edge];
  if (text === undefined) return;
  props.editor.setTime(edge, parseTypedTime(text, { isEnd: edge === "end" }));
  if (props.editor.problem.value?.field !== edge) {
    typed.value = Object.fromEntries(Object.entries(typed.value).filter(([key]) => key !== edge));
  }
}
</script>

<style scoped>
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
  font-size: var(--font-size-12-5);
  font-weight: 700;
}

/* −/+ only where dragging is fiddly: the details below the week */
.schedule-panel__step {
  display: none;
  flex: none;
  width: 30px;
  height: 34px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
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
</style>
