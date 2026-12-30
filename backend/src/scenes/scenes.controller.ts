import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from "@nestjs/common";

import { HandedOn } from "src/common/api/handed-on.decorator";
import { ResponseMessage } from "src/common/api/response-message.decorator";
import { SavePlace } from "src/common/api/save-place.decorator";
import { EntityIdPipe } from "src/common/pipes/entity-id.pipe";
import { MESSAGE_ID } from "src/messages/message-ids";
import { LoginParam, type LoginRef } from "../auth/request-login";
import type { HaUser } from "../preferences/ha-user";
import { HaUserParam } from "../preferences/ha-user.decorator";
import { CreateSceneDto } from "./dto/create-scene.dto";
import { PreviewSceneDto } from "./dto/preview-scene.dto";
import { RestoreSceneDto } from "./dto/restore-scene.dto";
import { SaveSceneDto } from "./dto/save-scene.dto";
import type { SceneDevice, ScenePreview, SceneView } from "./scene.model";
import { SceneCreateService } from "./scene-create.service";
import { ScenesService } from "./scenes.service";
import { SceneTrialsService } from "./trials/scene-trials.service";

@Controller("scenes")
export class ScenesController {
  constructor(
    private readonly scenes: ScenesService,
    private readonly sceneCreate: SceneCreateService,
    private readonly trials: SceneTrialsService,
  ) {}

  /** A new, empty scene in scenes.yaml, sorted into a folder if one is given. */
  @Post()
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.flowCreated)
  create(@Body() dto: CreateSceneDto): Promise<{ entityId: string }> {
    return this.sceneCreate.create(dto);
  }

  /** A device as it would join a scene, with its current state as the starting values. */
  @Get("device/:deviceId")
  candidate(@Param("deviceId", EntityIdPipe) deviceId: string): Promise<SceneDevice> {
    return this.scenes.candidate(deviceId);
  }

  @Get(":entityId")
  get(@Param("entityId", EntityIdPipe) entityId: string): Promise<SceneView> {
    return this.scenes.get(entityId);
  }

  @Put(":entityId")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.sceneSaved)
  save(
    @HaUserParam() user: HaUser | undefined,
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: SaveSceneDto,
  ): Promise<SceneView> {
    return this.scenes.save({ entityId, entities: dto.entities, base: dto.base, user });
  }

  @Post(":entityId/preview")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.scenePreviewShown)
  preview(
    @LoginParam() login: LoginRef | undefined,
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() { entities, trialId }: PreviewSceneDto,
  ): Promise<ScenePreview> {
    return this.trials.preview({ sceneId: entityId, trialId, entities, login });
  }

  @Delete(":entityId")
  @HandedOn({ message: MESSAGE_ID.entryHandedOnDelete })
  @ResponseMessage(MESSAGE_ID.flowDeleted)
  async delete(@Param("entityId", EntityIdPipe) entityId: string): Promise<null> {
    await this.scenes.delete(entityId);
    return null;
  }

  @Post(":entityId/restore")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.sceneRestored)
  async restore(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() { entityIds: deviceIds, trialId }: RestoreSceneDto,
  ): Promise<null> {
    await this.trials.restore({ sceneId: entityId, trialId, deviceIds });
    return null;
  }
}
