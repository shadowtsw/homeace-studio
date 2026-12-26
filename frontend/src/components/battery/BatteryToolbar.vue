<template>
  <!-- Part of the fixed head (variant A, owner 27.11.): stays while the list scrolls -->
  <div ref="bar" class="battery-bar">
    <SegmentedControl
      v-model="battery.quick"
      class="battery-bar__seg"
      :options="quickOptions"
      :label="t('battery.show')"
    />
    <span class="battery-bar__spacer" />
    <div ref="group" class="battery-bar__group" :class="{ 'is-wrapped': isWrapped }">
      <SelectField
        v-model="battery.kind"
        class="battery-bar__select"
        :options="
          BATTERY_KIND_FILTER.map((option) => ({
            value: option,
            label: t(`battery.kinds.${option}`),
          }))
        "
        :aria-label="t('battery.kindLabel')"
      />
      <SelectField
        v-model="battery.grouping"
        class="battery-bar__select"
        :options="
          BATTERY_GROUPING.map((option) => ({
            value: option,
            label: t(`battery.groupings.${option}`),
          }))
        "
        :aria-label="t('battery.groupingLabel')"
      />
      <button
        class="battery-bar__btn"
        :class="{ 'is-on': battery.isRulesOpen }"
        type="button"
        :aria-expanded="battery.isRulesOpen"
        @click="battery.isRulesOpen = !battery.isRulesOpen"
      >
        <span class="mdi mdi-tune-variant" />{{ t("battery.rules") }}
      </button>
      <span class="battery-bar__notify"><slot name="notify" /></span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useResizeObserver } from "@vueuse/core";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import SegmentedControl from "@/components/common/SegmentedControl.vue";
import SelectField from "@/components/common/SelectField.vue";
import { useBatteryStore } from "@/stores/batteryStore";
import type { SegmentedOption } from "@/types/segmented";
import {
  BATTERY_GROUPING,
  BATTERY_KIND_FILTER,
  BATTERY_QUICK,
  type BatteryQuick,
} from "@/utils/battery/batteryView";

/** Filters with numbers, devices, grouping, rules and the notification of the battery view. */
const { t } = useI18n();
const battery = useBatteryStore();

/**
 * Owner 29.11.: in one line the whole group sits on the right; once it wraps under the filters, its
 * fields start on the left and only the notification goes to the right. CSS cannot tell whether a
 * line wrapped, so it is measured (without the class, then set).
 */
const bar = useTemplateRef("bar");
const group = useTemplateRef("group");
const isWrapped = ref(false);

async function measureWrap(): Promise<void> {
  const element = group.value;
  const seg = bar.value?.firstElementChild;
  if (!element || !seg) return;
  isWrapped.value = false;
  await nextTick();
  isWrapped.value = element.getBoundingClientRect().top > seg.getBoundingClientRect().top + 2;
}

useResizeObserver(bar, () => void measureWrap());
watch(
  () => [battery.notify?.automation, battery.overview?.counts],
  () => void measureWrap(),
);

// The numbers of "unter X %" and "still" warn in colour, but only when there is something (owner
// 28.11.: "still 0" in red looked like a problem)
const quickOptions = computed<SegmentedOption<BatteryQuick>[]>(() =>
  BATTERY_QUICK.map((option) => {
    const count = countOf(option);
    return {
      value: option,
      label: quickLabel(option),
      count,
      class: count > 0 ? `battery-bar__q--${option}` : undefined,
    };
  }),
);

function quickLabel(option: BatteryQuick): string {
  if (option === "weak") {
    return t("battery.quick.weak", { percent: battery.overview?.settings.lowPercent ?? 30 });
  }
  return t(`battery.quick.${option}`);
}

function countOf(option: BatteryQuick): number {
  const counts = battery.overview?.counts;
  if (!counts) return 0;
  return option === "all" ? counts.all : counts[option];
}
</script>

<style scoped>
.battery-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}

/* The numbers of "unter X %" and "still" in their warning colours */
.battery-bar :deep(.battery-bar__q--weak .segmented__count) {
  color: var(--warn);
}

.battery-bar :deep(.battery-bar__q--silent .segmented__count) {
  color: var(--err);
}

.battery-bar__spacer {
  flex: 1 1 0;
  min-width: 0;
}

.battery-bar__group {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  min-width: 0;
}

.battery-bar__group.is-wrapped {
  flex: 1 1 100%;
  justify-content: flex-start;
}

.battery-bar__notify {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  max-width: 100%;
}

.battery-bar__group.is-wrapped .battery-bar__notify {
  margin-left: auto;
}

.battery-bar :deep(.segmented__item),
.battery-bar__btn {
  white-space: nowrap;
}

.battery-bar__select {
  width: auto;
  height: 32px;
  font-size: var(--font-size-12-5);
}

.battery-bar__btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: var(--surface);
  color: var(--fg);
  font: inherit;
  font-size: var(--font-size-12-5);
  font-weight: 600;
  cursor: pointer;
}

.battery-bar__btn.is-on {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

@media (max-width: 640px) {
  .battery-bar__seg {
    flex: 1 0 100%;
  }

  .battery-bar__spacer {
    display: none;
  }
}
</style>
