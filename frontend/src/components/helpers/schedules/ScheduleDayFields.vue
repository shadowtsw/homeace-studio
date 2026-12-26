<template>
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
    <small v-if="paleText !== ''" class="schedule-panel__pale">{{ paleText }}</small>
  </FormField>

  <FormField :label="t('schedule.scope.label')" :hint="scopeHint" is-group>
    <SegmentedControl
      v-model="settings.scheduleEditScope"
      class="schedule-panel__scope"
      :options="scopeOptions"
      :label="t('schedule.scope.label')"
    />
  </FormField>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import SegmentedControl from "@/components/common/SegmentedControl.vue";
import type { ScheduleEditor } from "@/composables/schedules/useScheduleEditor";
import { SCHEDULE_EDIT_SCOPE, type ScheduleEditScope } from "@/constants/schedules";
import { dayOf, type ScheduleBlock } from "@/core/schedules/scheduleBlocks";
import { WEEKDAYS } from "@/core/schedules/scheduleFormat";
import { useSettingsStore } from "@/stores/settingsStore";
import type { SegmentedOption } from "@/types/segmented";
import { dayLong, dayShort } from "@/utils/schedules/scheduleText";

/**
 * The days of the chosen block as chips (on, twin, pale where it does not fit) and "Ändern: Alle
 * gewählten Tage | Nur Mo" (kept per user). Part of `ScheduleBlockPanel`, with its class names.
 */
const props = defineProps<{
  editor: ScheduleEditor;
  /** The chosen block, where it would be while dragging. */
  block: ScheduleBlock;
}>();

const { t } = useI18n();
const settings = useSettingsStore();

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
    label: t("schedule.scope.one", { day: dayShort(t, dayOf(props.block.start)) }),
  },
]);

const scopeHint = computed(() =>
  isOne.value ? t("schedule.scope.hintOne") : t("schedule.scope.hintAll"),
);
</script>

<style scoped>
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
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--muted);
  font-size: var(--font-size-12-5);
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
  font-size: var(--font-size-12);
}

.schedule-panel__scope {
  justify-self: start;
}
</style>
