<template>
  <FormField :label="t('schedule.extras.label')" :hint="t('schedule.extras.hint')" is-group>
    <div v-if="rows.length > 0" ref="list" class="schedule-extras">
      <div v-for="row in rows" :key="row.key" class="schedule-extras__row" data-schedule-extra>
        <input
          class="field-input"
          :value="row.key"
          :aria-label="t('schedule.extras.name')"
          :class="{ 'is-invalid': badKey === row.key }"
          spellcheck="false"
          autocomplete="off"
          data-schedule-extra-name
          @change="editor.renameExtra(row.key, ($event.target as HTMLInputElement).value)"
        />
        <SegmentedControl
          v-if="row.kind === 'bool'"
          :model-value="row.value === true"
          :options="yesNo"
          :label="t('schedule.extras.valueOf', { key: row.key })"
          @update:model-value="(value) => editor.setExtraBool(row.key, value)"
        />
        <input
          v-else
          class="field-input"
          :value="row.text"
          :inputmode="row.kind === 'number' ? 'decimal' : undefined"
          :aria-label="t('schedule.extras.valueOf', { key: row.key })"
          :class="{ 'is-invalid': badValue === row.key }"
          autocomplete="off"
          :data-schedule-extra-value="row.key"
          @change="editor.setExtraValue(row.key, ($event.target as HTMLInputElement).value)"
        />
        <button
          class="icon-btn"
          type="button"
          :aria-label="t('schedule.extras.remove', { key: row.key })"
          :title="t('schedule.extras.removeShort')"
          @click="editor.removeExtra(row.key)"
        >
          <span class="mdi mdi-close" />
        </button>
        <SegmentedControl
          class="schedule-extras__kind"
          :model-value="row.kind"
          :options="kinds"
          :label="t('schedule.extras.kindOf', { key: row.key })"
          @update:model-value="(kind) => setKind(row.key, kind)"
        />
      </div>
    </div>
    <button class="btn schedule-extras__add" type="button" data-schedule-extra-add @click="add">
      <span class="mdi mdi-plus" /> {{ t("schedule.extras.add") }}
    </button>
  </FormField>
</template>

<script setup lang="ts">
import { computed, nextTick, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import SegmentedControl from "@/components/common/SegmentedControl.vue";
import type { ExtraKind, ScheduleEditor } from "@/composables/schedules/useScheduleEditor";
import type { ScheduleValue } from "@/core/schedules/scheduleFormat";
import type { SegmentedOption } from "@/types/segmented";

/**
 * The extras of the chosen block (HA's `data`): name and value as text, number or yes/no. They
 * stand on the schedule as attributes while the block runs; automations read them there.
 */

const props = defineProps<{ editor: ScheduleEditor }>();

const { t, locale } = useI18n();
const list = useTemplateRef("list");

const KEY_PROBLEMS = ["extraKey", "extraReserved", "extraTaken"];
const VALUE_PROBLEMS = ["extraNumber", "extraText"];

function kindOf(value: ScheduleValue): ExtraKind {
  if (typeof value === "boolean") return "bool";
  return typeof value === "number" ? "number" : "text";
}

/** A number as typed in the UI language, without thousands marks ("21,5", never "1.000"). */
function numberText(value: number): string {
  return new Intl.NumberFormat(locale.value, {
    useGrouping: false,
    maximumFractionDigits: 20,
  }).format(value);
}

const rows = computed(() =>
  Object.entries(props.editor.selected.value?.data ?? {}).map(([key, value]) => ({
    key,
    value,
    kind: kindOf(value),
    text: typeof value === "number" ? numberText(value) : String(value),
  })),
);

const badKey = computed(() => {
  const problem = props.editor.problem.value;
  return problem && KEY_PROBLEMS.includes(problem.code) ? problem.key : null;
});

const badValue = computed(() => {
  const problem = props.editor.problem.value;
  return problem && VALUE_PROBLEMS.includes(problem.code) ? problem.key : null;
});

const kinds = computed((): SegmentedOption<ExtraKind>[] => [
  { value: "text", label: t("schedule.extras.text") },
  { value: "number", label: t("schedule.extras.number") },
  { value: "bool", label: t("schedule.extras.bool") },
]);

const yesNo = computed((): SegmentedOption<boolean>[] => [
  { value: true, label: t("schedule.extras.yes") },
  { value: false, label: t("schedule.extras.no") },
]);

function setKind(key: string, kind: ExtraKind): void {
  props.editor.setExtraKind(key, kind, {
    yes: t("schedule.extras.yes").toLowerCase(),
    no: t("schedule.extras.no").toLowerCase(),
  });
}

/** A new extra ("modus", then "wert_2" …); the cursor goes into its value. */
async function add(): Promise<void> {
  const key = props.editor.addExtra({
    name: t("schedule.extras.firstName"),
    fallback: t("schedule.extras.fallbackName"),
  });
  if (!key) return;
  await nextTick();
  list.value
    ?.querySelector<HTMLInputElement>(`[data-schedule-extra-value="${CSS.escape(key)}"]`)
    ?.focus();
}
</script>

<style scoped>
.schedule-extras {
  display: grid;
  gap: 8px;
  width: 100%;
}

.schedule-extras__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: 6px;
  align-items: center;
}

.schedule-extras__row .field-input {
  width: 100%;
  min-width: 0;
}

.schedule-extras__row .field-input.is-invalid {
  border-color: var(--err);
  box-shadow: 0 0 0 1px var(--err);
}

.schedule-extras__kind {
  grid-column: 1 / 3;
  justify-self: start;
}

.schedule-extras__add {
  justify-self: start;
}
</style>
