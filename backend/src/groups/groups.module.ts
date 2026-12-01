import { Module } from "@nestjs/common";

import { HaModule } from "../ha/ha.module";
import { GroupsService } from "./groups.service";

/** Groups that are not named `group.…`: which ones an entity is in (renaming, check-up, dependencies). */
@Module({
  imports: [HaModule],
  providers: [GroupsService],
  exports: [GroupsService],
})
export class GroupsModule {}
