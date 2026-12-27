import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from "class-validator";

import { IsPlainName } from "../../common/pipes/is-plain-name";
import { REGISTRY_ID } from "../../entities/dto/entity.dto";
import { HELPER_NAME_MAX_LENGTH, ICON_MAX_LENGTH } from "../../helpers/helpers.constants";
import { MaxLabels } from "../../labels/max-labels";

/** More names than this are rarely meant; it keeps the request small. */
const ALIASES_MAX = 20;

/**
 * Every field is optional; missing ones stay. A blank name or icon goes back to the default. Area
 * and labels follow the same rules as for plain entities (UpdateEntityDto): labels go to HA's
 * registry unchecked by HA, so their form and number are limited here.
 */
export class UpdateEntryDto {
  /** Goes into the entry's own file too (`alias` / `name`): no control character, no half pair. */
  @IsOptional()
  @IsString()
  @MaxLength(HELPER_NAME_MAX_LENGTH)
  @IsPlainName()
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
  @MaxLabels({ forExisting: true })
  @IsString({ each: true })
  @Matches(REGISTRY_ID, { each: true })
  labelIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ALIASES_MAX)
  @IsString({ each: true })
  @MaxLength(HELPER_NAME_MAX_LENGTH, { each: true })
  // Only new ones need a plain name; the service compares with HA's list (requireNewNamesPlain)
  aliases?: string[];

  @IsOptional()
  @IsBoolean()
  isHidden?: boolean;

  @IsOptional()
  @IsBoolean()
  isDisabled?: boolean;
}
