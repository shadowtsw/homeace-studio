import { Body, Controller, Get, Param, Put, Query } from "@nestjs/common";

import { ResponseMessage } from "src/common/api/response-message.decorator";
import { SavePlace } from "src/common/api/save-place.decorator";
import { EntityIdPipe } from "src/common/pipes/entity-id.pipe";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { HaUser } from "../preferences/ha-user";
import { HaUserParam } from "../preferences/ha-user.decorator";
import { SaveFlowDto } from "./dto/save-flow.dto";
import { integrationDomainsIn } from "./device-blocks";
import type { DeviceWords, EditorCatalog, Flow } from "./editor.model";
import { EditorService } from "./editor.service";

@Controller("editor")
export class EditorController {
  constructor(private readonly editorService: EditorService) {}

  /** All trigger, condition and action types with translated names and their fields. */
  @Get("catalog")
  catalog(@Query("lang") language?: string): Promise<EditorCatalog> {
    return this.editorService.getCatalog({ language });
  }

  /**
   * HA's words of device blocks for these integrations (`?domains=light,mobile_app`), in the
   * language of the catalog; names that are no integration are skipped.
   */
  @Get("device-words")
  deviceWords(
    @Query("lang") language?: string,
    @Query("domains") domains?: string,
  ): Promise<DeviceWords> {
    return this.editorService.getDeviceWords({ language, domains: integrationDomainsIn(domains) });
  }

  /** The config of an automation or script, with names of the entities it mentions. */
  @Get("flows/:entityId")
  flow(@Param("entityId", EntityIdPipe) entityId: string): Promise<Flow> {
    return this.editorService.getFlow(entityId);
  }

  /** Replaces the whole config; PUT because the client always sends the complete flow. */
  @Put("flows/:entityId")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.flowSaved)
  save(
    @HaUserParam() user: HaUser | undefined,
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: SaveFlowDto,
  ): Promise<Flow> {
    return this.editorService.saveFlow({ entityId, config: dto.config, base: dto.base, user });
  }
}
