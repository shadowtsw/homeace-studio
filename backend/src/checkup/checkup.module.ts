import { Module } from "@nestjs/common";

import { BlueprintsModule } from "../blueprints/blueprints.module";
import { EntriesModule } from "../entries/entries.module";
import { GroupsModule } from "../groups/groups.module";
import { HelpersModule } from "../helpers/helpers.module";
import { OverlayModule } from "../overlay/overlay.module";
import { SnapshotModule } from "../snapshot/snapshot.module";
import { CheckupController } from "./checkup.controller";
import { CheckupService } from "./checkup.service";
import { NamesInFilesService } from "./names-in-files.service";

/** The check-up: references to missing or unavailable entities, unused helpers, idle automations. */
@Module({
  imports: [
    BlueprintsModule,
    EntriesModule,
    GroupsModule,
    HelpersModule,
    OverlayModule,
    SnapshotModule,
  ],
  controllers: [CheckupController],
  providers: [CheckupService, NamesInFilesService],
})
export class CheckupModule {}
