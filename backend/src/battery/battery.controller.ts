import { Body, Controller, Get, Param, Put } from "@nestjs/common";

import { ResponseMessage } from "src/common/api/response-message.decorator";
import { MESSAGE_ID } from "src/messages/message-ids";
import { BatteryService } from "./battery.service";
import type { BatteryOverview, BatterySettings } from "./battery.model";
import { BatterySettingsDto, BatteryTypeDto } from "./dto/battery.dto";

/** Batteries of the home (docs/api.md). Not part of the AI access. */
@Controller("battery")
export class BatteryController {
  constructor(private readonly battery: BatteryService) {}

  @Get()
  overview(): Promise<BatteryOverview> {
    return this.battery.overview();
  }

  @Put("settings")
  @ResponseMessage(MESSAGE_ID.batterySettingsSaved)
  saveSettings(@Body() dto: BatterySettingsDto): Promise<BatterySettings> {
    return this.battery.saveSettings(dto);
  }

  @Put("devices/:deviceId/type")
  @ResponseMessage(MESSAGE_ID.batteryTypeSaved)
  saveType(
    @Param("deviceId") deviceId: string,
    @Body() dto: BatteryTypeDto,
  ): Promise<BatterySettings> {
    return this.battery.saveType({ deviceId, type: dto.type });
  }
}
