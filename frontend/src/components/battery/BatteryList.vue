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

    <!-- Devices left out (phones by default): folded at the end -->
    <section v-if="unwatched.length" class="battery-list__group">
      <p class="battery-list__unwatched">
        <span class="mdi mdi-eye-off-outline" />
        {{ t("battery.unwatchedCount", { count: unwatched.length }, unwatched.length) }} ·
        <button
          class="battery-list__toggle"
          type="button"
          :aria-expanded="battery.isUnwatchedShown"
          @click="battery.isUnwatchedShown = !battery.isUnwatchedShown"
        >
          {{ battery.isUnwatchedShown ? t("battery.hideUnwatched") : t("battery.showUnwatched") }}
        </button>
      </p>
      <template v-if="battery.isUnwatchedShown">
        <h3 class="battery-list__head">
          <span class="mdi mdi-eye-off-outline" />{{ t("battery.unwatchedGroup") }}
          <span class="battery-list__line" />
        </h3>
        <p class="battery-list__note">{{ t("battery.unwatchedNote") }}</p>
        <BatteryDeviceCard
          v-for="device in unwatched"
          :key="device.deviceId"
          :device="device"
          @open="(id) => emit('open', id)"
        />
      </template>
    </section>

    <p class="battery-list__foot">
      {{ t("battery.foot") }}
      <button class="battery-list__toggle" type="button" @click="showMore">
        {{ t("settings.more") }} ›
      </button>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { GOOD_TO_KNOW_TOPIC } from "@/constants/settings";
import { useBatteryStore } from "@/stores/batteryStore";
import { useSettingsWindowStore } from "@/stores/settingsWindowStore";
import { groupDevices, visibleDevices } from "@/utils/battery/batteryView";

import BatteryDeviceCard from "./BatteryDeviceCard.vue";
import BatteryRulesPanel from "./BatteryRulesPanel.vue";

/** The devices of the battery view: silent ones on top, the rest grouped, weakest first. */
const emit = defineEmits<{ open: [entityId: string] }>();

const { t } = useI18n();
const battery = useBatteryStore();
const settingsWindow = useSettingsWindowStore();

/** "Mehr dazu": Gut zu wissen → Batterien. */
function showMore(): void {
  settingsWindow.showTopic(GOOD_TO_KNOW_TOPIC.batteries);
}

const shown = computed(() =>
  visibleDevices({ devices: battery.devices, quick: battery.quick, kind: battery.kind }),
);
const unwatched = computed(() => battery.devices.filter((device) => !device.isWatched));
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
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}

/* In the Durchsicht from 1100 px of content two cards side by side (CheckupCardView, owner
   12.12.); headings and notes keep the full row. */
@container checkup-card (min-width: 1100px) {
  .battery-list__group {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 12px;
  }

  .battery-list__group > :not(.battery-card) {
    grid-column: 1 / -1;
  }
}

.battery-list__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 6px 2px 0;
  color: var(--muted);
  font-size: var(--font-size-12);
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
  font-size: var(--font-size-12);
}

.battery-list__unwatched,
.battery-list__note {
  margin: 4px 2px 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.battery-list__toggle {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.battery-list__toggle:hover {
  text-decoration: underline;
}
</style>
