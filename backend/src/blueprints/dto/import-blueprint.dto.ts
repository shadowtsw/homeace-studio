import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
} from "class-validator";

import { IsWellFormedText } from "../../common/pipes/is-well-formed-text";
import { SOURCE_URL_MAX_LENGTH } from "../../core/blueprints/import/sourceUrl";
import { WRITABLE_PATH } from "../blueprints.constants";
import { CheckBlueprintDto } from "./blueprint.dto";

/** At most this many automations named as standing still after replacing. */
const ALLOW_STILL_MAX = 1_000;
const ENTITY_ID_MAX_LENGTH = 255;

/** A text from outside and where it would go (`existingPath` of the preview when replacing). */
export class PlanReplaceDto extends CheckBlueprintDto {
  /** Below `blueprints/<domain>/`, never in `homeace/` (own ones) or `homeassistant/` (HA's own). */
  @IsString()
  @Matches(WRITABLE_PATH)
  path!: string;
}

export class ImportBlueprintDto extends PlanReplaceDto {
  /** Replace a blueprint that is there already; only after the user said so. */
  @IsOptional()
  @IsBoolean()
  allowOverride?: boolean;

  /**
   * Replacing: the automations the dialog named as standing still afterwards (0.17.3, Fund 82).
   * One that would and is not named refuses the whole replace.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ALLOW_STILL_MAX)
  @IsString({ each: true })
  @MaxLength(ENTITY_ID_MAX_LENGTH, { each: true })
  allowStill?: string[];

  /**
   * Where the browser fetched it; never with a user name or password, they would land in HA's file.
   * Query and fragment are taken and cut by the service (`storedSourceUrl`), so an older client
   * that sends them is not locked out.
   */
  @IsOptional()
  @IsUrl({
    protocols: ["http", "https"],
    require_protocol: true,
    require_tld: false,
    disallow_auth: true,
  })
  @MaxLength(SOURCE_URL_MAX_LENGTH)
  @IsWellFormedText()
  sourceUrl?: string;
}
