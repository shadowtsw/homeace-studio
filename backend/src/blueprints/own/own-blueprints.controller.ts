import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common";

import { ResponseMessage } from "src/common/api/response-message.decorator";
import { SavePlace } from "src/common/api/save-place.decorator";
import { EntityIdPipe } from "src/common/pipes/entity-id.pipe";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import type { HaUser } from "../../preferences/ha-user";
import { HaUserParam } from "../../preferences/ha-user.decorator";
import { BLUEPRINTS_ROUTE } from "../blueprints.constants";
import {
  AdoptFlowDto,
  BlueprintRefQuery,
  CreateOwnBlueprintDto,
  MoveFlowDto,
  OwnRecipeDto,
  PlanOwnVersionDto,
  OwnVersionQuery,
  RestoreCopyDto,
  UpdateOwnBlueprintDto,
} from "../dto/blueprint.dto";
import { DEFAULT_COPY_LANGUAGE } from "./frozen-copy";
import type { FlowAsks } from "./own-asks";
import { OwnAsksService } from "./own-asks.service";
import { OwnHistoryRestartService } from "./own-history-restart.service";
import type {
  AdoptedFlow,
  BehindRow,
  MovedFlow,
  OwnCreated,
  OwnSaved,
  OwnVersionsView,
  UpdatePlan,
} from "./own-blueprints.model";
import { OwnBlueprintsService } from "./own-blueprints.service";
import { OwnNamesService } from "./own-names.service";
import type { NameCheck } from "../trigger-names";

/** Own blueprints and their versions (docs/api.md, "Blueprints"). */
@Controller(BLUEPRINTS_ROUTE)
export class OwnBlueprintsController {
  constructor(
    private readonly own: OwnBlueprintsService,
    private readonly restarts: OwnHistoryRestartService,
    private readonly names: OwnNamesService,
    private readonly asksOf: OwnAsksService,
  ) {}

  /** A new own blueprint from a recipe, at a free path in `homeace/`. */
  @Post("own")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.blueprintSaved)
  create(
    @Body() dto: CreateOwnBlueprintDto,
    @HaUserParam() user: HaUser | undefined,
  ): Promise<OwnCreated> {
    return this.own.create({
      recipe: dto.recipe,
      note: dto.note,
      fromEntityId: dto.fromEntityId,
      user,
    });
  }

  @Get("own/versions")
  versions(@Query() ref: BlueprintRefQuery): Promise<OwnVersionsView> {
    return this.own.versions(ref);
  }

  /** "Versionsgeschichte neu beginnen": an unreadable version file is kept aside (finding 6 v2). */
  @Post("own/versions/restart")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.blueprintVersionsRestarted)
  restart(@Body() ref: BlueprintRefQuery): Promise<{ keptAs: string | null }> {
    return this.restarts.restart(ref);
  }

  /** Automations on older versions and what moving each onto the newest means. */
  @Get("own/behind")
  behind(@Query() ref: BlueprintRefQuery): Promise<BehindRow[]> {
    return this.own.behind(ref);
  }

  /** Automations whose own steps ask for trigger IDs, by place (0.17.3, Session 140). */
  @Get("own/asks")
  asks(@Query() ref: BlueprintRefQuery): Promise<FlowAsks[]> {
    return this.asksOf.asks(ref);
  }

  @Get("own/version")
  version(@Query() query: OwnVersionQuery): Promise<Recipe> {
    return this.own.version(query);
  }

  /** What the next version means for each automation on the main file; nothing is saved. */
  @Post("own/plan")
  @HttpCode(HttpStatus.OK)
  plan(
    @Body() dto: PlanOwnVersionDto,
    @HaUserParam() user: HaUser | undefined,
  ): Promise<UpdatePlan> {
    return this.own.plan({
      domain: dto.domain,
      path: dto.path,
      recipe: dto.recipe,
      note: dto.note,
      checkFlows: dto.checkFlows === true,
      user,
    });
  }

  /** A new own blueprint before saving: what the names in its trigger formulas mean (Fund 86). */
  @Post("own/names")
  @HttpCode(HttpStatus.OK)
  nameCheck(@Body() dto: OwnRecipeDto): Promise<NameCheck> {
    return this.names.names(dto.recipe);
  }

  /** Saves the next version; `stayOn` keep the version so far through its frozen copy. */
  @Put("own")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.blueprintVersionSaved)
  update(
    @Body() dto: UpdateOwnBlueprintDto,
    @HaUserParam() user: HaUser | undefined,
  ): Promise<OwnSaved> {
    return this.own.update({
      domain: dto.domain,
      path: dto.path,
      recipe: dto.recipe,
      note: dto.note,
      stayOn: dto.stayOn,
      allowDrop: dto.allowDrop ?? [],
      allowUnreadable: dto.allowUnreadable === true,
      language: dto.language ?? DEFAULT_COPY_LANGUAGE,
      user,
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
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: MoveFlowDto,
    @HaUserParam() user: HaUser | undefined,
  ): Promise<MovedFlow> {
    return this.own.moveFlow({
      entityId,
      number: dto.number,
      values: dto.values,
      base: dto.base,
      user,
    });
  }

  /** "Automation auf die Blueprint umstellen": a plain flow runs from an own blueprint afterwards. */
  @Post("flows/:entityId/adopt")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.blueprintAdopted)
  adopt(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: AdoptFlowDto,
    @HaUserParam() user: HaUser | undefined,
  ): Promise<AdoptedFlow> {
    return this.own.adoptFlow({
      entityId,
      domain: dto.domain,
      path: dto.path,
      values: dto.values,
      allowDifferent: dto.allowDifferent === true,
      user,
    });
  }
}
