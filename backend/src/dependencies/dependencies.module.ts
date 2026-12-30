import { Module } from "@nestjs/common";

import { GroupsModule } from "../groups/groups.module";
import { HelpersModule } from "../helpers/helpers.module";
import { SnapshotModule } from "../snapshot/snapshot.module";
import { DependenciesController } from "./dependencies.controller";
import { DependenciesService } from "./dependencies.service";

/** Dependencies: what an automation, script, scene or helper uses, and who uses it. */
@Module({
  imports: [GroupsModule, HelpersModule, SnapshotModule],
  controllers: [DependenciesController],
  providers: [DependenciesService],
  exports: [DependenciesService],
})
export class DependenciesModule {}
