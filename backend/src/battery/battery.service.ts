import { Inject, Injectable, NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import { CATEGORY_SCOPE } from "../categories/categories.constants";
import { buildDependencyIndex } from "../dependencies/dependency-analysis";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaCategory, HaEntityRegistryEntry, HaLabel } from "../ha/ha.types";
import { OVERLAY_REPOSITORY } from "../overlay/overlay.constants";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import { HomeSnapshotService } from "../snapshot/home-snapshot.service";
import { analyzeBatteries, countBatteries } from "./battery-analysis";
import { DEVICE_ID_PATTERN } from "./battery.constants";
import { normalizeNotifyRecord, withCurrentEntityId } from "./battery-notify-options";
import { cleanBatteryType, normalizeBatterySettings } from "./battery-settings";
import type { BatteryDevice, BatteryOverview, BatteryRule, BatterySettings } from "./battery.model";

export type BatterySettingsInput = Pick<BatterySettings, "lowPercent" | "restHours"> & {
  rules: BatteryRule[];
};

/**
 * The battery overview: every device with a battery, read fresh from HA's data, with the settings
 * kept once for the whole home. Never offered through the AI access (MCP).
 */
@Injectable()
export class BatteryService {
  constructor(
    private readonly snapshots: HomeSnapshotService,
    private readonly ha: HaConnectionService,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
  ) {}

  async overview(now = Date.now()): Promise<BatteryOverview> {
    const [snapshot, labels, entityCategories, overlay] = await Promise.all([
      this.snapshots.get(),
      this.ha.call<HaLabel[]>({ type: HA_COMMAND.labelRegistryList }),
      this.ha.call<HaCategory[]>({
        type: HA_COMMAND.categoryRegistryList,
        payload: { scope: CATEGORY_SCOPE.entities },
      }),
      this.overlay.read(),
    ]);
    const settings = normalizeBatterySettings(overlay.battery);
    const devices = analyzeBatteries({
      states: snapshot.states,
      registry: snapshot.registry,
      devices: snapshot.devices,
      areas: snapshot.areas,
      labels,
      entityCategories,
      entries: snapshot.entries,
      dependencies: buildDependencyIndex(snapshot),
      settings,
      now,
      ownFlowIds: ownFlowIdsOf({ raw: overlay.batteryNotify, registry: snapshot.registry }),
    });
    const usedLabels = new Set(devices.flatMap((device) => device.labels));
    const usedAreas = new Set(devices.map((device) => device.areaId));

    return {
      devices,
      counts: countBatteries(devices),
      settings,
      choices: {
        labels: labels
          .filter((label) => usedLabels.has(label.name))
          .map((label) => ({ id: label.label_id, name: label.name }))
          .sort((first, second) => first.name.localeCompare(second.name)),
        areas: snapshot.areas
          .filter((area) => usedAreas.has(area.area_id))
          .map((area) => ({ id: area.area_id, name: area.name }))
          .sort((first, second) => first.name.localeCompare(second.name)),
        deviceTypes: [...new Set(devices.map((device) => device.deviceType))].sort(),
      },
    };
  }

  /** Threshold and rules; checked by the DTO and once more by the same rules as every read. */
  async saveSettings(input: BatterySettingsInput): Promise<BatterySettings> {
    const updated = await this.overlay.update((overlay) => {
      const current = normalizeBatterySettings(overlay.battery);
      const battery = normalizeBatterySettings({ ...current, ...input });
      return { ...overlay, battery };
    });
    return normalizeBatterySettings(updated.battery);
  }

  /**
   * The battery type the user entered for a device; empty removes it.
   *
   * @throws NotFoundException `BATTERY_DEVICE_NOT_FOUND` for an id that is no device with a battery.
   */
  async saveType({ deviceId, type }: { deviceId: string; type: string }): Promise<BatterySettings> {
    await this.requireDevice(deviceId);

    const text = cleanBatteryType(type);
    const updated = await this.overlay.update((overlay) => {
      const current = normalizeBatterySettings(overlay.battery);
      const types = { ...current.types };
      if (text) types[deviceId] = text;
      else delete types[deviceId];
      return { ...overlay, battery: { ...current, types } };
    });
    return normalizeBatterySettings(updated.battery);
  }

  /**
   * "Nicht überwachen" / "Wieder überwachen" for a device. A choice equal to the default (watched,
   * phones not) is dropped, so a phone left alone follows the default.
   *
   * @throws NotFoundException `BATTERY_DEVICE_NOT_FOUND` for an id that is no device with a battery.
   */
  async saveWatch({
    deviceId,
    watch,
  }: {
    deviceId: string;
    watch: boolean;
  }): Promise<BatterySettings> {
    const device = await this.requireDevice(deviceId);

    const updated = await this.overlay.update((overlay) => {
      const current = normalizeBatterySettings(overlay.battery);
      const choices = { ...current.watch };
      if (watch === !device.isPhone) delete choices[deviceId];
      else choices[deviceId] = watch;
      return { ...overlay, battery: { ...current, watch: choices } };
    });
    return normalizeBatterySettings(updated.battery);
  }

  private async requireDevice(deviceId: string): Promise<BatteryDevice> {
    const device = DEVICE_ID_PATTERN.test(deviceId)
      ? (await this.overview()).devices.find((item) => item.deviceId === deviceId)
      : undefined;
    if (!device) {
      throw new NotFoundException(apiError({ message: MESSAGE_ID.batteryDeviceNotFound }));
    }
    return device;
  }
}

/**
 * The automation "Bei schwacher Batterie benachrichtigen" HomeAce made, if any, under the entity ID
 * it has now (it may have been renamed since).
 */
function ownFlowIdsOf({
  raw,
  registry,
}: {
  raw: unknown;
  registry: HaEntityRegistryEntry[];
}): string[] {
  const record = normalizeNotifyRecord(raw);
  return record ? [withCurrentEntityId({ record, registry }).entityId] : [];
}
