import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from "@nestjs/common";

import { ResponseMessage } from "src/common/api/response-message.decorator";
import { SavePlace } from "src/common/api/save-place.decorator";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { NotifyStatus } from "./battery-notify.model";
import { BatteryNotifyService } from "./battery-notify.service";
import { BatteryService } from "./battery.service";
import type { BatteryOverview, BatterySettings } from "./battery.model";
import {
  BatteryNotifyDto,
  BatteryNotifyTargetsDto,
  BatterySettingsDto,
  BatteryTypeDto,
  BatteryWatchDto,
} from "./dto/battery.dto";

/** Batteries of the home (docs/api.md). Not part of the AI access. */
@Controller("battery")
export class BatteryController {
  constructor(
    private readonly battery: BatteryService,
    private readonly notify: BatteryNotifyService,
  ) {}

  @Get()
  overview(): Promise<BatteryOverview> {
    return this.battery.overview();
  }

  @Put("settings")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.batterySettingsSaved)
  async saveSettings(@Body() dto: BatterySettingsDto): Promise<BatterySettings> {
    const settings = await this.battery.saveSettings(dto);
    // Rules change when a device counts as silent: the notification follows (never throws)
    void this.notify.refresh();
    return settings;
  }

  /** The battery notification HomeAce made, and the ways HA offers to send messages. */
  @Get("notify")
  notifyStatus(): Promise<NotifyStatus> {
    return this.notify.status();
  }

  @Post("notify")
  @SavePlace()
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.batteryNotifyCreated)
  createNotify(@Body() dto: BatteryNotifyDto): Promise<{ entityId: string }> {
    return this.notify.create({
      name: dto.name,
      categoryPath: dto.categoryPath ?? null,
      options: dto.options,
    });
  }

  /** "Ziele ändern": who gets the messages; only the target list in the automation changes. */
  @Put("notify/targets")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.batteryNotifyTargetsSaved)
  async saveNotifyTargets(@Body() dto: BatteryNotifyTargetsDto): Promise<NotifyStatus> {
    await this.notify.setTargets(dto.targets);
    return this.notify.status();
  }

  @Put("devices/:deviceId/type")
  @ResponseMessage(MESSAGE_ID.batteryTypeSaved)
  saveType(
    @Param("deviceId") deviceId: string,
    @Body() dto: BatteryTypeDto,
  ): Promise<BatterySettings> {
    return this.battery.saveType({ deviceId, type: dto.type });
  }

  @Put("devices/:deviceId/watch")
  @ResponseMessage(MESSAGE_ID.batteryWatchSaved)
  async saveWatch(
    @Param("deviceId") deviceId: string,
    @Body() dto: BatteryWatchDto,
  ): Promise<BatterySettings> {
    const settings = await this.battery.saveWatch({ deviceId, watch: dto.watch });
    // A device left out gets no message any more (never throws)
    void this.notify.refresh();
    return settings;
  }
}
