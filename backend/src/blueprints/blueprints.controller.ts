import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post, Query } from "@nestjs/common";

import { ResponseMessage } from "src/common/api/response-message.decorator";
import { SavePlace } from "src/common/api/save-place.decorator";
import { MESSAGE_ID } from "src/messages/message-ids";
import { isOwnPath } from "./blueprint-paths";
import { BLUEPRINTS_ROUTE } from "./blueprints.constants";
import type {
  BlueprintListRow,
  BlueprintSummary,
  BlueprintView,
  ImportPreview,
} from "./blueprints.model";
import { BlueprintsService } from "./blueprints.service";
import { BlueprintStandStillService } from "./stand-still.service";
import type { YamlValueCheck } from "./check/blueprint-check";
import { BlueprintRefQuery, CheckBlueprintDto, YamlValueDto } from "./dto/blueprint.dto";
import { ImportBlueprintDto, PlanReplaceDto } from "./dto/import-blueprint.dto";
import { ImportReplaceService, type ReplaceRow } from "./import-replace.service";
import { OwnBlueprintsService } from "./own/own-blueprints.service";
import { OwnVersionMarksService, withVersionMarks } from "./own/own-version-marks";

/** HA's blueprints (docs/api.md, "Blueprints"). Paths contain `/`, so they travel as query. */
@Controller(BLUEPRINTS_ROUTE)
export class BlueprintsController {
  constructor(
    private readonly blueprints: BlueprintsService,
    private readonly own: OwnBlueprintsService,
    private readonly standStill: BlueprintStandStillService,
    private readonly marks: OwnVersionMarksService,
    private readonly replacing: ImportReplaceService,
  ) {}

  @Get()
  async list(): Promise<BlueprintListRow[]> {
    const rows = await this.standStill.uncounted().then((still) => this.blueprints.list(still));
    // The rows too: frozen copies no history knows are found by their files (Fund 118)
    return withVersionMarks(rows, await this.marks.marks(rows));
  }

  /** An installed blueprint as a recipe, or why HomeAce cannot show it as one. */
  @Get("read")
  read(@Query() ref: BlueprintRefQuery): Promise<BlueprintView> {
    return this.blueprints.read(ref);
  }

  /** The automations or scripts made from it, by entity ID. */
  @Get("users")
  users(@Query() ref: BlueprintRefQuery): Promise<string[]> {
    return this.blueprints.users(ref);
  }

  /** Checks a text from outside; nothing is saved. A refusal is an answer (`isOk: false`). */
  @Post("check")
  @HttpCode(HttpStatus.OK)
  preview(@Body() dto: CheckBlueprintDto): Promise<ImportPreview> {
    return this.blueprints.preview(dto.text);
  }

  /**
   * Reads a value typed as YAML (selector `object`) like HA would, in the worker; nothing is saved.
   * A refusal is an answer (`isOk: false`, line and column).
   */
  @Post("yaml-value")
  @HttpCode(HttpStatus.OK)
  yamlValue(@Body() dto: YamlValueDto): Promise<YamlValueCheck> {
    return this.blueprints.readYamlValue(dto.text);
  }

  /**
   * Checks the text again and saves what HomeAce writes from it. Replacing asks HA about the
   * automations on it first (0.17.3, Fund 82; `ImportReplaceService`).
   */
  @Post("import")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.blueprintSaved)
  import(@Body() dto: ImportBlueprintDto): Promise<BlueprintSummary> {
    const { text, path, sourceUrl } = dto;
    if (dto.allowOverride !== true) {
      return this.blueprints.importText({ text, path, allowOverride: false, sourceUrl });
    }
    return this.replacing.replace({ text, path, sourceUrl, allowStill: dto.allowStill ?? [] });
  }

  /** What replacing the blueprint at `path` with this text does to each automation on it. */
  @Post("import/plan")
  @HttpCode(HttpStatus.OK)
  planReplace(@Body() dto: PlanReplaceDto): Promise<ReplaceRow[]> {
    return this.replacing.plan(dto);
  }

  /** An own file goes through its versions: a frozen copy keeps its version in the list. */
  @Delete()
  @ResponseMessage(MESSAGE_ID.blueprintDeleted)
  async delete(@Query() ref: BlueprintRefQuery): Promise<null> {
    if (isOwnPath(ref.path)) await this.own.delete(ref);
    else await this.blueprints.delete(ref);
    return null;
  }
}
