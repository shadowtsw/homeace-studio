import { Module } from "@nestjs/common";

import { HaModule } from "../ha/ha.module";
import { DevicesController } from "./devices.controller";
import { HomeFactsService } from "./home-facts.service";
import { LookupsController } from "./lookups.controller";

@Module({
  imports: [HaModule],
  controllers: [LookupsController, DevicesController],
  providers: [HomeFactsService],
  exports: [HomeFactsService],
})
export class LookupsModule {}
