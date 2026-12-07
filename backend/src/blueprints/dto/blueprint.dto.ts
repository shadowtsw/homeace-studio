import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
} from "class-validator";

import { CATEGORY_PATH_MAX_LENGTH } from "../../categories/categories.constants";
import { BLUEPRINT_DOMAIN, type BlueprintDomain } from "../../core/blueprints/blueprintFormat";
import { FLOW_NAME_MAX_LENGTH } from "../../editor/editor.constants";
import {
  BLUEPRINT_PATH_MAX_LENGTH,
  BLUEPRINT_TEXT_MAX_LENGTH,
  SOURCE_URL_MAX_LENGTH,
  WRITABLE_PATH,
} from "../blueprints.constants";

const DOMAINS = Object.values(BLUEPRINT_DOMAIN);

/** One installed blueprint, as HA lists it (`?domain=automation&path=homeace/motion_light.yaml`). */
export class BlueprintRefQuery {
  @IsIn(DOMAINS)
  domain!: BlueprintDomain;

  @IsString()
  @IsNotEmpty()
  @MaxLength(BLUEPRINT_PATH_MAX_LENGTH)
  path!: string;
}

/** A blueprint text from outside: a file, a link the browser fetched, pasted text. */
export class CheckBlueprintDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(BLUEPRINT_TEXT_MAX_LENGTH)
  text!: string;
}

export class ImportBlueprintDto extends CheckBlueprintDto {
  /** Below `blueprints/<domain>/`, never in `homeace/` (own blueprints only). */
  @IsString()
  @Matches(WRITABLE_PATH)
  path!: string;

  /** Replace a blueprint that is there already; only after the user said so. */
  @IsOptional()
  @IsBoolean()
  allowOverride?: boolean;

  @IsOptional()
  @IsUrl({ protocols: ["http", "https"], require_protocol: true, require_tld: false })
  @MaxLength(SOURCE_URL_MAX_LENGTH)
  sourceUrl?: string;
}

/** Labels one new flow gets at most; HA's own dialog has no limit, a request needs one. */
const LABELS_MAX = 50;
const ID_MAX_LENGTH = 100;

/** Values of a blueprint flow: input key → value. Checked by `cleanValues` and `buildForm`. */
export class BlueprintValuesDto {
  @IsObject()
  values!: Record<string, unknown>;
}

/** A new automation or script from an installed blueprint (A3), placed like a new flow (probe8). */
export class CreateFromBlueprintDto extends BlueprintValuesDto {
  @IsIn(DOMAINS)
  domain!: BlueprintDomain;

  @IsString()
  @IsNotEmpty()
  @MaxLength(BLUEPRINT_PATH_MAX_LENGTH)
  path!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(FLOW_NAME_MAX_LENGTH)
  name!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATEGORY_PATH_MAX_LENGTH)
  categoryPath?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(ID_MAX_LENGTH)
  areaId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(LABELS_MAX)
  @IsString({ each: true })
  @MaxLength(ID_MAX_LENGTH, { each: true })
  labelIds?: string[];
}
