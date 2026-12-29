import { Module } from "@nestjs/common";

import { OverlayModule } from "../overlay/overlay.module";
import { SurroundingsModule } from "../surroundings/surroundings.module";
import { PreferencesController } from "./preferences.controller";
import { PreferencesService } from "./preferences.service";

/** Settings per HA user: who is there, and their kept values in the overlay. */
@Module({
  imports: [OverlayModule, SurroundingsModule],
  controllers: [PreferencesController],
  providers: [PreferencesService],
})
export class PreferencesModule {}
