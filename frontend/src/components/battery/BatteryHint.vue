<template>
  <div v-for="device in devices" :key="device.deviceId" class="battery-hint" role="note">
    <span class="mdi mdi-battery-alert-variant-outline" />
    <span>
      {{ textOf(device) }}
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
import { silentHours } from "@/utils/battery/batteryView";

/** On top of a flow that uses a device with a weak or silent battery (owner's wish, dummy Stand 2). */
const props = defineProps<{ entityId: string }>();

const { t } = useI18n();
const battery = useBatteryStore();
const checkup = useCheckupStore();
const studio = useStudioStore();
const { durationText } = useBatteryTexts();

const devices = computed(() => battery.careByUser.get(props.entityId) ?? []);

function textOf(device: BatteryDevice): string {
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
