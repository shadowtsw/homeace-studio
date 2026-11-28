<template>
  <div class="battery-list">
    <BatteryRulesPanel v-if="battery.isRulesOpen" />

    <p v-if="!battery.hasLoaded" class="battery-list__empty">{{ t("checkup.loading") }}</p>
    <p v-else-if="!battery.devices.length" class="battery-list__empty">{{ t("battery.none") }}</p>
    <p v-else-if="!shown.length" class="battery-list__empty">{{ t("battery.empty") }}</p>

    <template v-else>
      <section v-if="grouped.silent.length" class="battery-list__group">
        <h3 class="battery-list__head battery-list__head--silent">
          <span class="mdi mdi-signal-off" />{{ t("battery.silentGroup") }}
          <span class="battery-list__line" />
        </h3>
        <BatteryDeviceCard
          v-for="device in grouped.silent"
          :key="device.deviceId"
          :device="device"
          @open="(id) => emit('open', id)"
        />
      </section>

      <section v-for="group in grouped.groups" :key="group.key" class="battery-list__group">
        <h3 class="battery-list__head">
          <span
            v-if="battery.grouping === 'folder'"
            class="mdi"
            :class="group.key ? 'mdi-folder-outline' : 'mdi-folder-off-outline'"
          />
          <span v-else-if="battery.grouping === 'area'" class="mdi mdi-map-marker-outline" />
          {{ groupTitle(group.key) }}
          <span class="battery-list__line" />
        </h3>
        <BatteryDeviceCard
          v-for="device in group.devices"
          :key="device.deviceId"
          :device="device"
          @open="(id) => emit('open', id)"
        />
      </section>
    </template>

    <p class="battery-list__foot">{{ t("battery.foot") }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useBatteryStore } from "@/stores/batteryStore";
import { groupDevices, visibleDevices } from "@/utils/battery/batteryView";

import BatteryDeviceCard from "./BatteryDeviceCard.vue";
import BatteryRulesPanel from "./BatteryRulesPanel.vue";

/** The devices of the battery view: silent ones on top, the rest grouped, weakest first. */
const emit = defineEmits<{ open: [entityId: string] }>();

const { t } = useI18n();
const battery = useBatteryStore();

const shown = computed(() =>
  visibleDevices({ devices: battery.devices, quick: battery.quick, kind: battery.kind }),
);
const grouped = computed(() => groupDevices({ devices: shown.value, grouping: battery.grouping }));

function groupTitle(key: string): string {
  if (battery.grouping === "level") return t("battery.groupings.level");
  if (key) return key.split("/").join(" / ");
  return battery.grouping === "folder" ? t("battery.noFolder") : t("battery.noArea");
}
</script>

<style scoped>
.battery-list {
  display: grid;
  gap: 12px;
}

.battery-list__group {
  display: grid;
  gap: 8px;
}

.battery-list__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 6px 2px 0;
  color: var(--muted);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.battery-list__head--silent {
  color: var(--err);
}

.battery-list__line {
  flex: 1;
  height: 1px;
  background: var(--line);
}

.battery-list__empty {
  margin: 0;
  padding: 14px 4px;
  color: var(--muted);
}

.battery-list__foot {
  margin: 8px 2px 0;
  color: var(--faint);
  font-size: 12px;
}
</style>
