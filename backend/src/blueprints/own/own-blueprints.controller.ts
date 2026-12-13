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
  Query,
} from "@nestjs/common";
import type { IncomingHttpHeaders } from "node:http";

import { ResponseMessage } from "src/common/api/response-message.decorator";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { Recipe } from "../../core/blueprints/recipe";
import { haUserFrom } from "../../preferences/ha-user";
import { BLUEPRINTS_ROUTE } from "../blueprints.constants";
import type { BlueprintSummary } from "../blueprints.model";
import {
  AdoptFlowDto,
  BlueprintRefQuery,
  CreateOwnBlueprintDto,
  MoveFlowDto,
  OwnPlanDto,
  OwnVersionQuery,
  RestoreCopyDto,
  UpdateOwnBlueprintDto,
} from "../dto/blueprint.dto";
import { DEFAULT_COPY_LANGUAGE } from "./frozen-copy";
import {
  OwnBlueprintsService,
  type AdoptedFlow,
  type BehindRow,
  type MovedFlow,
  type OwnVersionsView,
  type UpdatePlan,
} from "./own-blueprints.service";

/** Own blueprints and their versions (docs/api.md, "Blueprints"). */
@Controller(BLUEPRINTS_ROUTE)
export class OwnBlueprintsController {
  constructor(private readonly own: OwnBlueprintsService) {}

  /** A new own blueprint from a recipe, at a free path in `homeace/`. */
  @Post("own")
  @ResponseMessage(MESSAGE_ID.blueprintSaved)
  create(
    @Body() dto: CreateOwnBlueprintDto,
    @Headers() headers: IncomingHttpHeaders,
  ): Promise<BlueprintSummary> {
    return this.own.create({
      recipe: dto.recipe,
      note: dto.note,
      fromEntityId: dto.fromEntityId,
      user: userOf(headers),
    });
  }

  @Get("own/versions")
  versions(@Query() ref: BlueprintRefQuery): Promise<OwnVersionsView> {
    return this.own.versions(ref);
  }

  /** Automations on older versions and what moving each onto the newest means. */
  @Get("own/behind")
  behind(@Query() ref: BlueprintRefQuery): Promise<BehindRow[]> {
    return this.own.behind(ref);
  }

  @Get("own/version")
  version(@Query() query: OwnVersionQuery): Promise<Recipe> {
    return this.own.version(query);
  }

  /** What the next version means for each automation on the main file; nothing is saved. */
  @Post("own/plan")
  @HttpCode(HttpStatus.OK)
  plan(@Body() dto: OwnPlanDto, @Headers() headers: IncomingHttpHeaders): Promise<UpdatePlan> {
    return this.own.plan({
      domain: dto.domain,
      path: dto.path,
      recipe: dto.recipe,
      note: dto.note,
      user: userOf(headers),
    });
  }

  /** Saves the next version; `stayOn` keep the version so far through its frozen copy. */
  @Put("own")
  @ResponseMessage(MESSAGE_ID.blueprintVersionSaved)
  update(
    @Body() dto: UpdateOwnBlueprintDto,
    @Headers() headers: IncomingHttpHeaders,
  ): Promise<OwnVersionsView> {
    return this.own.update({
      domain: dto.domain,
      path: dto.path,
      recipe: dto.recipe,
      note: dto.note,
      stayOn: dto.stayOn,
      allowDrop: dto.allowDrop ?? [],
      language: dto.language ?? DEFAULT_COPY_LANGUAGE,
      user: userOf(headers),
    });
  }

  /** "Rückgängig" after "Datei entfernen" (R36-14): the frozen copy of a version written again. */
  @Post("own/copy")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.blueprintCopyRestored)
  async restoreCopy(@Body() dto: RestoreCopyDto): Promise<{ path: string }> {
    const path = await this.own.restoreCopy({
      domain: dto.domain,
      path: dto.path,
      number: dto.number,
      language: dto.language ?? DEFAULT_COPY_LANGUAGE,
    });
    return { path };
  }

  /** "Auf Version N umstellen": only forward, with the values for that version. */
  @Post("flows/:entityId/move")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.blueprintMoved)
  move(
    @Param("entityId") entityId: string,
    @Body() dto: MoveFlowDto,
    @Headers() headers: IncomingHttpHeaders,
  ): Promise<MovedFlow> {
    return this.own.moveFlow({
      entityId,
      number: dto.number,
      values: dto.values,
      user: userOf(headers),
    });
  }

  /** "Automation auf die Blueprint umstellen": a plain flow runs from an own blueprint afterwards. */
  @Post("flows/:entityId/adopt")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.blueprintAdopted)
  adopt(
    @Param("entityId") entityId: string,
    @Body() dto: AdoptFlowDto,
    @Headers() headers: IncomingHttpHeaders,
  ): Promise<AdoptedFlow> {
    return this.own.adoptFlow({
      entityId,
      domain: dto.domain,
      path: dto.path,
      values: dto.values,
      allowDifferent: dto.allowDifferent === true,
      user: userOf(headers),
    });
  }
}

function userOf(headers: IncomingHttpHeaders) {
  return haUserFrom(headers) ?? undefined;
}
