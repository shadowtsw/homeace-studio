<template>
  <!-- Part of the fixed head (variant A, owner 27.11.): stays while the list scrolls -->
  <div class="battery-bar">
    <div class="battery-bar__seg" role="group" :aria-label="t('battery.show')">
      <button
        v-for="option in BATTERY_QUICK"
        :key="option"
        type="button"
        :class="[`battery-bar__q--${option}`, { 'is-on': battery.quick === option }]"
        :aria-pressed="battery.quick === option"
        @click="battery.quick = option"
      >
        {{ quickLabel(option) }}<span class="battery-bar__n">{{ countOf(option) }}</span>
      </button>
    </div>
    <span class="battery-bar__spacer" />
    <select
      v-model="battery.kind"
      class="field-input battery-bar__select"
      :aria-label="t('battery.kindLabel')"
    >
      <option v-for="option in BATTERY_KIND_FILTER" :key="option" :value="option">
        {{ t(`battery.kinds.${option}`) }}
      </option>
    </select>
    <select
      v-model="battery.grouping"
      class="field-input battery-bar__select"
      :aria-label="t('battery.groupingLabel')"
    >
      <option v-for="option in BATTERY_GROUPING" :key="option" :value="option">
        {{ t(`battery.groupings.${option}`) }}
      </option>
    </select>
    <button
      class="battery-bar__btn"
      :class="{ 'is-on': battery.isRulesOpen }"
      type="button"
      :aria-expanded="battery.isRulesOpen"
      @click="battery.isRulesOpen = !battery.isRulesOpen"
    >
      <span class="mdi mdi-tune-variant" />{{ t("battery.rules") }}
    </button>
    <slot name="notify" />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { useBatteryStore } from "@/stores/batteryStore";
import {
  BATTERY_GROUPING,
  BATTERY_KIND_FILTER,
  BATTERY_QUICK,
  type BatteryQuick,
} from "@/utils/battery/batteryView";

/** Filters with numbers, devices, grouping, rules (and later the notification) of the battery view. */
const { t } = useI18n();
const battery = useBatteryStore();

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

.battery-bar__seg {
  display: flex;
  gap: 2px;
  max-width: 100%;
  overflow-x: auto;
  padding: 3px;
  border-radius: 9px;
  background: var(--sunken);
}

.battery-bar__seg button {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.battery-bar__seg button.is-on {
  background: var(--surface);
  color: var(--fg);
}

.battery-bar__n {
  font-variant-numeric: tabular-nums;
  opacity: 0.8;
}

.battery-bar__q--weak .battery-bar__n {
  color: var(--warn);
  opacity: 1;
}

.battery-bar__q--silent .battery-bar__n {
  color: var(--err);
  opacity: 1;
}

.battery-bar__spacer {
  flex: 1;
}

.battery-bar__select {
  width: auto;
  height: 32px;
  font-size: 12.5px;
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
  font-size: 12.5px;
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
