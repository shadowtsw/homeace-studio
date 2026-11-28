import { defineStore } from "pinia";
import { computed, ref } from "vue";

import {
  fetchBattery,
  saveBatterySettings,
  saveBatteryType,
  type BatteryOverview,
  type BatterySettingsInput,
  type SaveBatteryTypeOptions,
} from "@/services/batteryService";

/**
 * Every device with a battery and the battery settings of the home. Loaded with the page, after
 * every change of the entries and once a minute, so levels and silent devices are current without
 * reloading (sensor values do not come with the live updates on purpose).
 */
export const useBatteryStore = defineStore("battery", () => {
  const overview = ref<BatteryOverview | null>(null);
  const hasLoaded = ref(false);
  let running: Promise<void> | null = null;

  const devices = computed(() => overview.value?.devices ?? []);
  /** Weak or silent: what the check-up counts. */
  const needsCareCount = computed(() => overview.value?.counts.needsCare ?? 0);

  /** One load at a time; calls during a load share it. */
  function load(): Promise<void> {
    running ??= (async () => {
      try {
        overview.value = await fetchBattery();
        hasLoaded.value = true;
      } catch (error) {
        console.error("Loading the batteries failed", error);
      } finally {
        running = null;
      }
    })();

    return running;
  }

  async function saveSettings(settings: BatterySettingsInput): Promise<void> {
    await saveBatterySettings(settings);
    await load();
  }

  async function saveType(options: SaveBatteryTypeOptions): Promise<void> {
    await saveBatteryType(options);
    await load();
  }

  return { overview, devices, needsCareCount, hasLoaded, load, saveSettings, saveType };
});
