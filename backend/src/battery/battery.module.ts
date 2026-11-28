import { Module } from "@nestjs/common";

import { HaModule } from "../ha/ha.module";
import { OverlayModule } from "../overlay/overlay.module";
import { SnapshotModule } from "../snapshot/snapshot.module";
import { BatteryController } from "./battery.controller";
import { BatteryService } from "./battery.service";

/** Batteries: level, silent devices, rules, battery types (docs/features/battery.md). */
@Module({
  imports: [HaModule, OverlayModule, SnapshotModule],
  controllers: [BatteryController],
  providers: [BatteryService],
})
export class BatteryModule {}
