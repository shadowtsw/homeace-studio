import {
  Body,
  Controller,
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
import { TracesService } from "../traces/traces.service";
import {
  BlueprintFlowsService,
  type BlueprintValues,
  type CreatedFromBlueprint,
  type ValueWarning,
} from "./blueprint-flows.service";
import { BLUEPRINTS_ROUTE } from "./blueprints.constants";
import { BlueprintValuesDto, CreateFromBlueprintDto, RunningFlowsDto } from "./dto/blueprint.dto";

/** Automations and scripts made from a blueprint (docs/api.md, "Blueprints"). */
@Controller(`${BLUEPRINTS_ROUTE}/flows`)
export class BlueprintFlowsController {
  constructor(
    private readonly blueprintFlows: BlueprintFlowsService,
    private readonly traces: TracesService,
  ) {}

  /** A new flow from an installed blueprint; values that do not fit come back as warnings. */
  @Post()
  @ResponseMessage(MESSAGE_ID.flowCreated)
  create(@Body() dto: CreateFromBlueprintDto): Promise<CreatedFromBlueprint> {
    return this.blueprintFlows.create(dto);
  }

  /** Which of these are in a run right now; saving one ends that run (probe11/12). */
  @Post("running")
  @HttpCode(HttpStatus.OK)
  running(@Body() dto: RunningFlowsDto): Promise<string[]> {
    return this.traces.runningOf(dto.entityIds);
  }

  @Get(":entityId/values")
  values(@Param("entityId") entityId: string): Promise<BlueprintValues> {
    return this.blueprintFlows.values(entityId);
  }

  /** Replaces all values (A4); a run in progress ends. */
  @Put(":entityId/values")
  @ResponseMessage(MESSAGE_ID.blueprintValuesSaved)
  changeValues(
    @Param("entityId") entityId: string,
    @Body() dto: BlueprintValuesDto,
    @Headers() headers: IncomingHttpHeaders,
  ): Promise<ValueWarning[]> {
    const user = haUserFrom(headers) ?? undefined;
    return this.blueprintFlows.changeValues({ entityId, values: dto.values, user });
  }
}
