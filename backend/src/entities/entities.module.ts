import { Module } from "@nestjs/common";

import { SameEntriesService } from "../common/api/same-entries.service";
import { EditorModule } from "../editor/editor.module";
import { HaModule } from "../ha/ha.module";
import { OverlayModule } from "../overlay/overlay.module";
import { EntitiesController } from "./entities.controller";
import { EntitiesService } from "./entities.service";

@Module({
  imports: [HaModule, OverlayModule, EditorModule],
  controllers: [EntitiesController],
  providers: [EntitiesService, SameEntriesService],
  exports: [EntitiesService],
})
export class EntitiesModule {}
