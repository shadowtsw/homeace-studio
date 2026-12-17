import { Body, Controller, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";

import { ResponseMessage } from "src/common/api/response-message.decorator";
import { EntityIdPipe } from "src/common/pipes/entity-id.pipe";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { EntityMoveResult } from "../entity-sorting/entity-sorting.model";
import { CategoriesService } from "./categories.service";
import { MoveEntitiesDto } from "./dto/move-entities.dto";
import { MoveEntityDto } from "./dto/move-entity.dto";

/** Folders for plain entities; reading them is part of `GET /api/entities` (lookups). */
@Controller("entities")
export class EntityFoldersController {
  constructor(private readonly categoriesService: CategoriesService) {}

  /**
   * Several at once (at most 100): one registry read instead of one per entity. Answers per
   * entity; one that fails does not stop the others.
   */
  @Post("move")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.entryMoved)
  async moveMany(
    @Body() dto: MoveEntitiesDto,
  ): Promise<{ entityId: string; status: EntityMoveResult["status"] }[]> {
    return this.categoriesService.moveEntitiesTo({
      entityIds: dto.entityIds,
      targetPath: dto.categoryPath,
    });
  }

  /** Like moving an entry: an action that may create and delete HA categories on the way. */
  @Post(":entityId/move")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.entryMoved)
  async move(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: MoveEntityDto,
  ): Promise<null> {
    await this.categoriesService.moveEntity({ entityId, targetPath: dto.categoryPath });

    return null;
  }
}
