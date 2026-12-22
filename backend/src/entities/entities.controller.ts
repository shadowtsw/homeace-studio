import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  type PipeTransform,
} from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import { ResponseMessage } from "../common/api/response-message.decorator";
import { SavePlace } from "../common/api/save-place.decorator";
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

/** `domain.object_id` as HA writes it; anything else never reaches HA. */
const ENTITY_ID = /^[a-z0-9_]{1,64}\.[a-z0-9_]{1,255}$/;

/** Refuses an entity ID in the path that HA could not have. */
export class EntityIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (typeof value !== "string" || !ENTITY_ID.test(value)) {
      throw new BadRequestException(
        apiError({ message: MESSAGE_ID.entryIdInvalid, details: { params: { entityId: "" } } }),
      );
    }
    return value;
  }
}

/**
 * Plain entities (lights, sensors …): their properties in HA's entity registry, the area of their
 * device, favorite and note (docs/api.md, "Entities"). The list itself is `GET /api/entities`
 * (lookups). Not offered to the AI assistant.
 */
@Controller("entities")
export class EntitiesController {
  constructor(private readonly entities: EntitiesService) {}

  /** Favorites and notes of all entities. */
  @Get("extras")
  extras(): Promise<{ favorites: string[]; notes: Record<string, string> }> {
    return this.entities.extras();
  }

  /** The same change for several ticked entities, each with its own result. */
  @Post("bulk")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.entitiesBulkDone)
  bulk(@Body() dto: BulkEntitiesDto): Promise<BulkEntityResult[]> {
    return this.entities.updateMany({ entityIds: dto.entityIds, changes: dto.changes });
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
