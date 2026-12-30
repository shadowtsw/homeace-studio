import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Put,
} from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { HandedOn } from "src/common/api/handed-on.decorator";
import { ResponseMessage } from "src/common/api/response-message.decorator";
import { SavePlace } from "src/common/api/save-place.decorator";
import { EntityIdPipe } from "src/common/pipes/entity-id.pipe";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { HaUser } from "../preferences/ha-user";
import { HaUserParam } from "../preferences/ha-user.decorator";
import { NameVersionDto } from "./dto/name-version.dto";
import {
  VERSION_KIND,
  type RestoreResult,
  type TrashItem,
  type VersionKind,
  type VersionsView,
} from "./versions.model";
import { ShownVersionsService } from "./shown-versions.service";
import { VersionsService } from "./versions.service";

function isVersionKind(value: string): value is VersionKind {
  return Object.values<string>(VERSION_KIND).includes(value);
}

/**
 * Earlier versions of automations, scripts and scenes (docs/api.md). Only through the app's API:
 * versions hold whole configs and are never offered over the AI access (MCP).
 */
@Controller("versions")
export class VersionsController {
  constructor(
    private readonly versions: VersionsService,
    private readonly shown: ShownVersionsService,
  ) {}

  /** Deleted automations, scripts and scenes, kept for 30 days ("Kürzlich gelöscht"). */
  @Get("trash")
  trash(): Promise<TrashItem[]> {
    return this.versions.trash();
  }

  @Post("trash/:kind/:key/restore")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.trashRestored)
  restoreFromTrash(
    @HaUserParam() user: HaUser | undefined,
    @Param("kind") kind: string,
    @Param("key") key: string,
  ): Promise<{ entityId: string; name: string }> {
    if (!isVersionKind(kind)) {
      throw new NotFoundException(
        apiError({ message: MESSAGE_ID.trashNotFound, details: { params: { key } } }),
      );
    }
    return this.versions.restoreFromTrash({ kind, key, user });
  }

  @Get(":entityId")
  async list(@Param("entityId", EntityIdPipe) entityId: string): Promise<VersionsView> {
    const view = await this.versions.list(entityId);
    return this.shown.of(view);
  }

  @Put(":entityId/:versionId/name")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.versionSaved)
  async name(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Param("versionId") versionId: string,
    @Body() dto: NameVersionDto,
  ): Promise<VersionsView> {
    const view = await this.versions.name({
      entityId,
      versionId,
      name: dto.name ?? null,
      confirmDrop: dto.confirmDrop === true,
    });
    return this.shown.of(view);
  }

  @Post(":entityId/close")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.versionClosed)
  async close(@Param("entityId", EntityIdPipe) entityId: string): Promise<VersionsView> {
    const view = await this.versions.closeOpen(entityId);
    return this.shown.of(view);
  }

  @Post(":entityId/:versionId/restore")
  @HandedOn({ message: MESSAGE_ID.entryHandedOnRestore })
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.versionRestored)
  async restore(
    @HaUserParam() user: HaUser | undefined,
    @Param("entityId", EntityIdPipe) entityId: string,
    @Param("versionId") versionId: string,
  ): Promise<RestoreResult> {
    const result = await this.versions.restore({ entityId, versionId, user });
    return this.shown.of(result);
  }
}
