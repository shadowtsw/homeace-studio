import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
} from "class-validator";

import { BLUEPRINT_DOMAIN, type BlueprintDomain } from "../../core/blueprints/blueprintFormat";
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
