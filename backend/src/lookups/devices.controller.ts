import { Controller, Get } from "@nestjs/common";

import type { DeviceOption } from "./home-facts";
import { HomeFactsService } from "./home-facts.service";

/** HA's devices for the device field of a blueprint form (0.17). */
@Controller()
export class DevicesController {
  constructor(private readonly homeFacts: HomeFactsService) {}

  /**
   * Every device with maker, model, model number and integrations; blueprints filter devices by
   * those.
   */
  @Get("devices")
  devices(): Promise<DeviceOption[]> {
    return this.homeFacts.devices();
  }
}
