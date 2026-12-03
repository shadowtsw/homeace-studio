import { Module } from "@nestjs/common";

import { HaModule } from "../ha/ha.module";
import { OverlayModule } from "../overlay/overlay.module";
import { EntitiesController } from "./entities.controller";
import { EntitiesService } from "./entities.service";

@Module({
  imports: [HaModule, OverlayModule],
  controllers: [EntitiesController],
  providers: [EntitiesService],
  exports: [EntitiesService],
})
export class EntitiesModule {}
