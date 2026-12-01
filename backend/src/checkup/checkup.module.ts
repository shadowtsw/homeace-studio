import { Module } from "@nestjs/common";

import { GroupsModule } from "../groups/groups.module";
import { OverlayModule } from "../overlay/overlay.module";
import { SnapshotModule } from "../snapshot/snapshot.module";
import { CheckupController } from "./checkup.controller";
import { CheckupService } from "./checkup.service";

/** The check-up: references to missing or unavailable entities, unused helpers, idle automations. */
@Module({
  imports: [GroupsModule, OverlayModule, SnapshotModule],
  controllers: [CheckupController],
  providers: [CheckupService],
})
export class CheckupModule {}
