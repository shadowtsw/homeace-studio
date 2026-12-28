import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from "@nestjs/common";

import { ResponseMessage } from "../common/api/response-message.decorator";
import { SameEntriesService } from "../common/api/same-entries.service";
import { SavePlace } from "../common/api/save-place.decorator";
import { EntityIdPipe } from "../common/pipes/entity-id.pipe";
import { MESSAGE_ID } from "../messages/message-ids";
import {
  BulkEntitiesDto,
  DeviceAreaDto,
  UpdateEntityDisplayDto,
  UpdateEntityDto,
  UpdateEntityExtrasDto,
} from "./dto/entity.dto";
import {
  EntitiesService,
  type BulkEntityResult,
  type DeviceAreaResult,
  type EntityUpdateResult,
} from "./entities.service";
import type { EntityProperties } from "./entity-properties";

/**
 * Plain entities (lights, sensors …): their properties in HA's entity registry, the area of their
 * device, favorite and note (docs/api.md, "Entities"). The list itself is `GET /api/entities`
 * (lookups). Not offered to the AI assistant.
 */
@Controller("entities")
export class EntitiesController {
  constructor(
    private readonly entities: EntitiesService,
    private readonly sameEntries: SameEntriesService,
  ) {}

  /** Favorites and notes of all entities. */
  @Get("extras")
  extras(): Promise<{ favorites: string[]; notes: Record<string, string> }> {
    return this.entities.extras();
  }

  /** The same change for several ticked entities, each with its own result. */
  @Post("bulk")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.entitiesBulkDone)
  async bulk(@Body() dto: BulkEntitiesDto): Promise<BulkEntityResult[]> {
    const { entityIds, changes } = dto;
    const { same, handedOn } = await this.sameEntries.split(dto);
    const results = await this.entities.updateMany({ entityIds: same, changes });

    return this.sameEntries.inOrder<BulkEntityResult>({
      entityIds,
      results,
      handedOn,
      refused: (entityId) => ({
        entityId,
        isOk: false,
        message: MESSAGE_ID.entryHandedOnChange,
        params: { entityId },
      }),
    });
  }

  @Get(":entityId/properties")
  properties(@Param("entityId", EntityIdPipe) entityId: string): Promise<EntityProperties> {
    return this.entities.properties(entityId);
  }

  /** Name, icon, area, labels, aliases, hidden, disabled, "Show as". */
  @Patch(":entityId")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.entryUpdated)
  update(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: UpdateEntityDto,
  ): Promise<EntityUpdateResult> {
    return this.entities.update({ entityId, changes: dto });
  }

  /** Unit and decimal places. */
  @Patch(":entityId/display")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.entryUpdated)
  updateDisplay(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: UpdateEntityDisplayDto,
  ): Promise<EntityProperties> {
    return this.entities.updateDisplay({ entityId, changes: dto });
  }

  @Patch(":entityId/extras")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.entryExtrasSaved)
  async updateExtras(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: UpdateEntityExtrasDto,
  ): Promise<null> {
    await this.entities.updateExtras({ entityId, extras: dto });

    return null;
  }

  /** Asked for on purpose only (the user confirmed it in a dialog): it moves the whole device. */
  @Post(":entityId/device-area")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.entityDeviceAreaSaved)
  deviceArea(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: DeviceAreaDto,
  ): Promise<DeviceAreaResult> {
    return this.entities.updateDeviceArea({ entityId, areaId: dto.areaId });
  }
}
