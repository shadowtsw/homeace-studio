import { defineStore } from "pinia";
import { computed, ref } from "vue";

import {
  createNotify as createNotifyRequest,
  fetchBattery,
  fetchNotifyStatus,
  saveBatterySettings,
  saveBatteryType,
  saveBatteryWatch,
  saveNotifyTargets as saveNotifyTargetsRequest,
  type BatteryOverview,
  type BatterySettingsInput,
  type CreateNotifyInput,
  type NotifyStatus,
  type NotifyTarget,
  type SaveBatteryTypeOptions,
  type SaveBatteryWatchOptions,
} from "@/services/batteryService";
import {
  needsCare,
  type BatteryGrouping,
  type BatteryKindFilter,
  type BatteryQuick,
} from "@/utils/battery/batteryView";

/**
 * Every device with a battery and the battery settings of the home, plus how the battery view is
 * filtered. Loaded with the page, after every change of the entries and once a minute, so levels
 * and silent devices are current without reloading (sensor values do not come with the live
 * updates on purpose).
 */
export const useBatteryStore = defineStore("battery", () => {
  const overview = ref<BatteryOverview | null>(null);
  const hasLoaded = ref(false);
  let running: Promise<void> | null = null;

  // How the view is filtered and grouped; kept while the page is open
  const quick = ref<BatteryQuick>("all");
  const kind = ref<BatteryKindFilter>("all");
  const grouping = ref<BatteryGrouping>("folder");
  const isRulesOpen = ref(false);
  /** Devices whose "betrifft N Einträge" is unfolded. */
  const openUses = ref<ReadonlySet<string>>(new Set());
  /** The device whose battery type is being typed; only one at a time. */
  const editingType = ref<string | null>(null);
  /** "Bei schwacher Batterie benachrichtigen": the automation, if made, and where messages can go. */
  const notify = ref<NotifyStatus | null>(null);
  /** The automation was deleted in HA: waits until the battery bar has said so once. */
  const isDeletedNoticePending = ref(false);
  /** The devices left out ("N nicht überwacht · zeigen") are unfolded at the end of the list. */
  const isUnwatchedShown = ref(false);

  const devices = computed(() => overview.value?.devices ?? []);
  /** Weak or silent: what the check-up counts. */
  const needsCareCount = computed(() => overview.value?.counts.needsCare ?? 0);
  /** Entries that use a weak or silent device: a battery mark in the list, a hint in the flow. */
  const careByUser = computed(() => {
    const map = new Map<string, typeof devices.value>();
    for (const device of devices.value.filter(needsCare)) {
      for (const user of device.usedBy)
        map.set(user.entityId, [...(map.get(user.entityId) ?? []), device]);
    }
    return map;
  });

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

  /** "Nicht überwachen" / "Wieder überwachen". Errors go to the caller. */
  async function saveWatch(options: SaveBatteryWatchOptions): Promise<void> {
    await saveBatteryWatch(options);
    await load();
  }

  /**
   * Reads the notification's state. A deletion in HA leaves a notice for the battery bar to say
   * once. Errors are only logged: the button then waits.
   */
  async function loadNotify(): Promise<void> {
    try {
      const status = await fetchNotifyStatus();
      notify.value = status;
      if (status.wasDeleted) isDeletedNoticePending.value = true;
    } catch (error) {
      console.error("Loading the battery notification failed", error);
    }
  }

  /** Makes the automation in HA. Errors go to the caller. */
  async function createNotify(input: CreateNotifyInput): Promise<string> {
    const { entityId } = await createNotifyRequest(input);
    await loadNotify();
    return entityId;
  }

  /** "Ziele ändern"; errors go to the caller. */
  async function saveNotifyTargets(targets: NotifyTarget[]): Promise<void> {
    notify.value = await saveNotifyTargetsRequest(targets);
  }

  function toggleUses(deviceId: string): void {
    const next = new Set(openUses.value);
    if (next.has(deviceId)) next.delete(deviceId);
    else next.add(deviceId);
    openUses.value = next;
  }

  return {
    overview,
    devices,
    needsCareCount,
    careByUser,
    hasLoaded,
    quick,
    kind,
    grouping,
    isRulesOpen,
    openUses,
    editingType,
    notify,
    isDeletedNoticePending,
    isUnwatchedShown,
    load,
    loadNotify,
    createNotify,
    saveNotifyTargets,
    saveSettings,
    saveType,
    saveWatch,
    toggleUses,
  };
});
