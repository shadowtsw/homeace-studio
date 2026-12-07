import { Module } from "@nestjs/common";

import { HaModule } from "../ha/ha.module";
import { BLUEPRINT_REPOSITORY } from "./blueprints.constants";
import { BlueprintsController } from "./blueprints.controller";
import { BlueprintsService } from "./blueprints.service";
import { BlueprintCheckerService, RUN_BLUEPRINT_CHECK } from "./check/blueprint-checker.service";
import { runCheckInWorker } from "./check/run-in-worker";
import { HaBlueprintRepository } from "./repositories/ha-blueprint.repository";

/** Blueprints and recipes (0.17): list, read, check and import from outside, delete. */
@Module({
  imports: [HaModule],
  controllers: [BlueprintsController],
  providers: [
    BlueprintsService,
    BlueprintCheckerService,
    { provide: RUN_BLUEPRINT_CHECK, useValue: runCheckInWorker },
    { provide: BLUEPRINT_REPOSITORY, useClass: HaBlueprintRepository },
  ],
  exports: [BlueprintsService, BlueprintCheckerService],
})
export class BlueprintsModule {}
