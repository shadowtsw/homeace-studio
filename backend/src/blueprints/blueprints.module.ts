import { dirname, join } from "node:path";

import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { DEMO_ENV, DEMO_LIMITS, isDemoMode } from "../demo/demo.constants";
import { EditorModule } from "../editor/editor.module";
import { EntriesModule } from "../entries/entries.module";
import { HaModule } from "../ha/ha.module";
import { LookupsModule } from "../lookups/lookups.module";
import { VersionsModule } from "../versions/versions.module";
import { DEFAULT_OVERLAY_FILE, OVERLAY_ENV } from "../overlay/overlay.constants";
import { BlueprintFlowsController } from "./blueprint-flows.controller";
import { BlueprintFlowsService } from "./blueprint-flows.service";
import { BLUEPRINT_REPOSITORY } from "./blueprints.constants";
import { BlueprintsController } from "./blueprints.controller";
import { BlueprintsService } from "./blueprints.service";
import { BlueprintCheckerService, RUN_BLUEPRINT_CHECK } from "./check/blueprint-checker.service";
import { runCheckInWorker } from "./check/run-in-worker";
import { SnapshotModule } from "../snapshot/snapshot.module";
import { OwnAsksService } from "./own/own-asks.service";
import { OwnBlueprintsController } from "./own/own-blueprints.controller";
import { OwnBlueprintsService } from "./own/own-blueprints.service";
import { OwnCopiesService } from "./own/own-copies.service";
import { OwnHistoryRestartService } from "./own/own-history-restart.service";
import { OwnLocksService } from "./own/own-locks.service";
import { OwnNamesService } from "./own/own-names.service";
import { OwnVersionMarksService } from "./own/own-version-marks";
import { FileOwnHistoryRepository } from "./repositories/file-own-history.repository";
import { HaBlueprintRepository } from "./repositories/ha-blueprint.repository";
import { MemoryOwnHistoryRepository } from "./repositories/memory-own-history.repository";
import {
  OWN_HISTORY_DIR,
  OWN_HISTORY_FOLDER,
  OWN_HISTORY_REPOSITORY,
  type OwnHistoryRepository,
} from "./repositories/own-history.repository";
import { FlowCheckService } from "./flow-check.service";
import { ImportReplaceService } from "./import-replace.service";
import { BlueprintRestoreCheckService } from "./restore-check.service";
import { BlueprintStandStillService } from "./stand-still.service";

/**
 * Blueprints and recipes (0.17): list, read, check and import from outside, delete; automations and
 * scripts made from one; own blueprints with versions.
 */
@Module({
  imports: [HaModule, EditorModule, EntriesModule, LookupsModule, SnapshotModule, VersionsModule],
  controllers: [BlueprintsController, BlueprintFlowsController, OwnBlueprintsController],
  providers: [
    BlueprintsService,
    BlueprintFlowsService,
    OwnAsksService,
    OwnBlueprintsService,
    OwnCopiesService,
    OwnHistoryRestartService,
    OwnLocksService,
    OwnNamesService,
    OwnVersionMarksService,
    BlueprintCheckerService,
    FlowCheckService,
    BlueprintStandStillService,
    ImportReplaceService,
    BlueprintRestoreCheckService,
    { provide: RUN_BLUEPRINT_CHECK, useValue: runCheckInWorker },
    { provide: BLUEPRINT_REPOSITORY, useClass: HaBlueprintRepository },
    {
      // Next to the overlay file: in the add-on /config/blueprint-versions (part of HA backups)
      provide: OWN_HISTORY_DIR,
      inject: [ConfigService],
      useFactory: (config: ConfigService): string => {
        const overlayFile = config.get<string>(OVERLAY_ENV.file)?.trim() || DEFAULT_OVERLAY_FILE;
        return join(dirname(overlayFile), OWN_HISTORY_FOLDER);
      },
    },
    {
      // The demo keeps them in memory, like its overlay
      provide: OWN_HISTORY_REPOSITORY,
      inject: [ConfigService, OWN_HISTORY_DIR],
      useFactory: (config: ConfigService, dir: string): OwnHistoryRepository =>
        isDemoMode(config.get<string>(DEMO_ENV))
          ? new MemoryOwnHistoryRepository(
              DEMO_LIMITS.ownBlueprintHistories,
              DEMO_LIMITS.ownBlueprintHistoryLength,
            )
          : new FileOwnHistoryRepository(dir),
    },
  ],
  exports: [
    BlueprintsService,
    BlueprintCheckerService,
    BlueprintStandStillService,
    OwnVersionMarksService,
  ],
})
export class BlueprintsModule {}
