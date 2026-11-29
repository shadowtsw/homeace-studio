import { Module } from "@nestjs/common";

import { EditorModule } from "../editor/editor.module";
import { EntriesModule } from "../entries/entries.module";
import { HaModule } from "../ha/ha.module";
import { LiveModule } from "../live/live.module";
import { OverlayModule } from "../overlay/overlay.module";
import { SnapshotModule } from "../snapshot/snapshot.module";
import { VersionsModule } from "../versions/versions.module";
import { BatteryController } from "./battery.controller";
import { BatteryNotifyService } from "./battery-notify.service";
import { BatteryService } from "./battery.service";

/** Batteries: level, silent devices, rules, battery types (docs/features/battery.md). */
@Module({
  imports: [
    HaModule,
    OverlayModule,
    SnapshotModule,
    EditorModule,
    EntriesModule,
    LiveModule,
    VersionsModule,
  ],
  controllers: [BatteryController],
  providers: [BatteryService, BatteryNotifyService],
})
export class BatteryModule {}
