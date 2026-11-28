<template>
  <!-- One box, however many devices (owner 28.11.: ~20 boxes buried the flow) -->
  <div v-if="devices.length" class="battery-hint" role="note">
    <span class="mdi mdi-battery-alert-variant-outline" />
    <span>
      {{ text }}
      <button class="battery-hint__link" type="button" @click="toBatteries">
        {{ t("battery.toBatteries") }}
      </button>
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useBatteryTexts } from "@/composables/battery/useBatteryTexts";
import { CHECKUP_BATTERY } from "@/constants/checkup";
import { CATEGORY_FILTER } from "@/constants/entries";
import type { BatteryDevice } from "@/services/batteryService";
import { useBatteryStore } from "@/stores/batteryStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useStudioStore } from "@/stores/studioStore";
import { hoursSince, silentHours } from "@/utils/battery/batteryView";

/** On top of a flow that uses a device with a weak or silent battery (owner's wish, dummy Stand 2). */
const props = defineProps<{ entityId: string }>();

const { t } = useI18n();
const battery = useBatteryStore();
const checkup = useCheckupStore();
const studio = useStudioStore();
const { durationText } = useBatteryTexts();

/** Names shown in the summary before "und N weitere". */
const NAMES_SHOWN = 3;

const devices = computed(() => battery.careByUser.get(props.entityId) ?? []);

const text = computed(() => {
  const list = devices.value;
  const [only] = list;
  if (list.length === 1 && only) return textOf(only);

  const rest = list.length - NAMES_SHOWN;
  const names = list.slice(0, NAMES_SHOWN).map((device) => device.name);
  if (rest > 0) names.push(t("battery.andMore", { count: rest }, rest));
  return t("battery.hintMany", { count: list.length, names: names.join(", ") }, list.length);
});

function textOf(device: BatteryDevice): string {
  if (device.unavailableSince) {
    const hours = hoursSince({ iso: device.unavailableSince, now: Date.now() });
    return t("battery.unreachableHint", { name: device.name, since: durationText(hours) });
  }
  if (device.isSilent) {
    const hours = silentHours({ device, now: Date.now() });
    return hours === null
      ? t("battery.silentHintNever", { name: device.name })
      : t("battery.silentHint", { name: device.name, since: durationText(hours) });
  }
  if (device.percent === null) return t("battery.lowHint", { name: device.name });
  return t("battery.weakHint", { name: device.name, percent: device.percent });
}

/** The check-up with the battery card; on phones the detail layer shows it right away. */
function toBatteries(): void {
  checkup.pick(CHECKUP_BATTERY);
  studio.selectCategory(CATEGORY_FILTER.checkup);
  studio.selectEntry(null);
}
</script>

<style scoped>
.battery-hint {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0 0 12px;
  padding: 11px 14px;
  border-radius: 12px;
  background: var(--warn-soft);
  color: var(--fg);
  font-size: 13px;
  line-height: 1.45;
}

.battery-hint > .mdi {
  color: var(--warn);
  font-size: 18px;
}

.battery-hint__link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}
</style>
