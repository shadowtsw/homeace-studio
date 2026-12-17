import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from "class-validator";

import { LABELS_MAX, REGISTRY_ID } from "../../entities/dto/entity.dto";
import { HELPER_NAME_MAX_LENGTH, ICON_MAX_LENGTH } from "../../helpers/helpers.constants";

/** More names than this are rarely meant; it keeps the request small. */
const ALIASES_MAX = 20;

/**
 * Every field is optional; missing ones stay. A blank name or icon goes back to the default. Area
 * and labels follow the same rules as for plain entities (UpdateEntityDto): labels go to HA's
 * registry unchecked by HA, so their form and number are limited here.
 */
export class UpdateEntryDto {
  @IsOptional()
  @IsString()
  @MaxLength(HELPER_NAME_MAX_LENGTH)
  name?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(ICON_MAX_LENGTH)
  icon?: string | null;

  /** null: no area of its own. */
  @IsOptional()
  @IsString()
  @Matches(REGISTRY_ID)
  areaId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(LABELS_MAX)
  @IsString({ each: true })
  @Matches(REGISTRY_ID, { each: true })
  labelIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ALIASES_MAX)
  @IsString({ each: true })
  @MaxLength(HELPER_NAME_MAX_LENGTH, { each: true })
  aliases?: string[];

  @IsOptional()
  @IsBoolean()
  isHidden?: boolean;

  @IsOptional()
  @IsBoolean()
  isDisabled?: boolean;
}
