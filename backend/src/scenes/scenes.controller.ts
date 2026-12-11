import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from "@nestjs/common";
import type { IncomingHttpHeaders } from "node:http";

import { ResponseMessage } from "src/common/api/response-message.decorator";
import { MESSAGE_ID } from "src/messages/message-ids";
import { haUserFrom } from "../preferences/ha-user";
import { CreateSceneDto } from "./dto/create-scene.dto";
import { RestoreSceneDto } from "./dto/restore-scene.dto";
import { SaveSceneDto } from "./dto/save-scene.dto";
import { SceneEntitiesDto } from "./dto/scene-entities.dto";
import type { SceneDevice, SceneView } from "./scene.model";
import { SceneCreateService } from "./scene-create.service";
import { ScenesService } from "./scenes.service";

@Controller("scenes")
export class ScenesController {
  constructor(
    private readonly scenes: ScenesService,
    private readonly sceneCreate: SceneCreateService,
  ) {}

  /** A new, empty scene in scenes.yaml, sorted into a folder if one is given. */
  @Post()
  @ResponseMessage(MESSAGE_ID.flowCreated)
  create(@Body() dto: CreateSceneDto): Promise<{ entityId: string }> {
    return this.sceneCreate.create(dto);
  }

  /** A device as it would join a scene, with its current state as the starting values. */
  @Get("device/:deviceId")
  candidate(@Param("deviceId") deviceId: string): Promise<SceneDevice> {
    return this.scenes.candidate(deviceId);
  }

  @Get(":entityId")
  get(@Param("entityId") entityId: string): Promise<SceneView> {
    return this.scenes.get(entityId);
  }

  @Put(":entityId")
  @ResponseMessage(MESSAGE_ID.sceneSaved)
  save(
    @Headers() headers: IncomingHttpHeaders,
    @Param("entityId") entityId: string,
    @Body() dto: SaveSceneDto,
  ): Promise<SceneView> {
    const user = haUserFrom(headers) ?? undefined;
    return this.scenes.save({ entityId, entities: dto.entities, base: dto.base, user });
  }

  @Post(":entityId/preview")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.scenePreviewShown)
  async preview(@Param("entityId") entityId: string, @Body() dto: SceneEntitiesDto): Promise<null> {
    await this.scenes.preview({ sceneId: entityId, entities: dto.entities });
    return null;
  }

  @Delete(":entityId")
  @ResponseMessage(MESSAGE_ID.flowDeleted)
  async delete(@Param("entityId") entityId: string): Promise<null> {
    await this.scenes.delete(entityId);
    return null;
  }

  @Post(":entityId/restore")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.sceneRestored)
  async restore(@Param("entityId") entityId: string, @Body() dto: RestoreSceneDto): Promise<null> {
    await this.scenes.restore({ sceneId: entityId, deviceIds: dto.entityIds });
    return null;
  }
}
