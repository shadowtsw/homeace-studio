import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from "@nestjs/common";

import { ResponseMessage } from "src/common/api/response-message.decorator";
import { SavePlace } from "src/common/api/save-place.decorator";
import { EntityIdPipe } from "src/common/pipes/entity-id.pipe";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { HaUser } from "../preferences/ha-user";
import { HaUserParam } from "../preferences/ha-user.decorator";
import type { BlueprintValues, CreatedFromBlueprint, SavedValues } from "./blueprint-flows.model";
import { BlueprintFlowsService } from "./blueprint-flows.service";
import { BLUEPRINTS_ROUTE } from "./blueprints.constants";
import {
  ChangeBlueprintValuesDto,
  CreateFromBlueprintDto,
  RunningFlowsDto,
} from "./dto/blueprint.dto";

/** Automations and scripts made from a blueprint (docs/api.md, "Blueprints"). */
@Controller(`${BLUEPRINTS_ROUTE}/flows`)
export class BlueprintFlowsController {
  constructor(private readonly blueprintFlows: BlueprintFlowsService) {}

  /** A new flow from an installed blueprint; values that do not fit come back as warnings. */
  @Post()
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.flowCreated)
  create(@Body() dto: CreateFromBlueprintDto): Promise<CreatedFromBlueprint> {
    return this.blueprintFlows.create(dto);
  }

  /** Which of these are in a run right now; saving one ends that run (probe11/12). */
  @Post("running")
  @HttpCode(HttpStatus.OK)
  running(@Body() dto: RunningFlowsDto): Promise<string[]> {
    return this.blueprintFlows.running(dto.entityIds);
  }

  @Get(":entityId/values")
  values(@Param("entityId", EntityIdPipe) entityId: string): Promise<BlueprintValues> {
    return this.blueprintFlows.values(entityId);
  }

  /** Replaces all values (A4); a run in progress ends. Changed in HA since `base`: 409. */
  @Put(":entityId/values")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.blueprintValuesSaved)
  changeValues(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: ChangeBlueprintValuesDto,
    @HaUserParam() user: HaUser | undefined,
  ): Promise<SavedValues> {
    return this.blueprintFlows.changeValues({ entityId, values: dto.values, base: dto.base, user });
  }
}
