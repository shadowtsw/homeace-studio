import { Module } from "@nestjs/common";

import { SameEntriesService } from "../common/api/same-entries.service";
import { HaModule } from "../ha/ha.module";
import { OverlayModule } from "../overlay/overlay.module";
import { CATEGORY_REPOSITORY } from "./categories.constants";
import { CategoriesController } from "./categories.controller";
import { CategoriesService } from "./categories.service";
import { CleanupController } from "./cleanup/cleanup.controller";
import { CleanupService } from "./cleanup/cleanup.service";
import { EntityFoldersController } from "./entity-folders.controller";
import { FoldersController } from "./folders.controller";
import { FoldersService } from "./folders.service";
import { HaCategoriesRepository } from "./repositories/ha-categories.repository";

@Module({
  imports: [HaModule, OverlayModule],
  controllers: [
    CategoriesController,
    FoldersController,
    CleanupController,
    EntityFoldersController,
  ],
  providers: [
    CategoriesService,
    FoldersService,
    CleanupService,
    SameEntriesService,
    { provide: CATEGORY_REPOSITORY, useClass: HaCategoriesRepository },
  ],
  exports: [CategoriesService],
})
export class CategoriesModule {}
