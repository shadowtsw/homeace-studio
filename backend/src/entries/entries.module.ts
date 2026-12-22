import { Module } from "@nestjs/common";

import { CategoriesModule } from "../categories/categories.module";
import { EditorModule } from "../editor/editor.module";
import { HaModule } from "../ha/ha.module";
import { HelpersModule } from "../helpers/helpers.module";
import { OverlayModule } from "../overlay/overlay.module";
import { ScenesModule } from "../scenes/scenes.module";
import { VersionsModule } from "../versions/versions.module";
import { ENTRY_REPOSITORY } from "./entries.constants";
import { EntriesController } from "./entries.controller";
import { EntriesService } from "./entries.service";
import { AlignNamesService } from "./names/align-names.service";
import { NameInFileService } from "./names/name-in-file.service";
import { HaEntriesRepository } from "./repositories/ha-entries.repository";
import { FLOW_RUN_REPOSITORY } from "./runs/flow-run.repository";
import { FlowRunsService } from "./runs/flow-runs.service";
import { HaFlowRunRepository } from "./runs/ha-flow-run.repository";

@Module({
  // Renaming writes the name into the config of flows, scenes and helpers too (Fund 104)
  imports: [
    HaModule,
    OverlayModule,
    CategoriesModule,
    EditorModule,
    ScenesModule,
    HelpersModule,
    VersionsModule,
  ],
  controllers: [EntriesController],
  providers: [
    EntriesService,
    NameInFileService,
    AlignNamesService,
    { provide: ENTRY_REPOSITORY, useClass: HaEntriesRepository },
    FlowRunsService,
    { provide: FLOW_RUN_REPOSITORY, useClass: HaFlowRunRepository },
  ],
  exports: [EntriesService, NameInFileService],
})
export class EntriesModule {}
