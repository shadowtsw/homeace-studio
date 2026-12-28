import { Body, Controller, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";

import { HandedOn } from "src/common/api/handed-on.decorator";
import { ResponseMessage } from "src/common/api/response-message.decorator";
import { SameEntriesService } from "src/common/api/same-entries.service";
import { EntityIdPipe } from "src/common/pipes/entity-id.pipe";
import { MESSAGE_ID } from "src/messages/message-ids";
import { ENTITY_MOVE_STATUS, type EntityMoveResult } from "../entity-sorting/entity-sorting.model";
import { CategoriesService } from "./categories.service";
import { MoveEntitiesDto } from "./dto/move-entities.dto";
import { MoveEntityDto } from "./dto/move-entity.dto";

/** Folders for plain entities; reading them is part of `GET /api/entities` (lookups). */
@Controller("entities")
export class EntityFoldersController {
  constructor(
    private readonly categoriesService: CategoriesService,
    private readonly sameEntries: SameEntriesService,
  ) {}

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
    const { same, handedOn } = await this.sameEntries.split(dto);
    const results = await this.categoriesService.moveEntitiesTo({
      entityIds: same,
      targetPath: dto.categoryPath,
    });

    return this.sameEntries.inOrder({
      entityIds: dto.entityIds,
      results,
      handedOn,
      refused: (entityId) => ({ entityId, status: ENTITY_MOVE_STATUS.handedOn }),
    });
  }

  /** Like moving an entry: an action that may create and delete HA categories on the way. */
  @Post(":entityId/move")
  @HandedOn({ message: MESSAGE_ID.entryHandedOnMove })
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
