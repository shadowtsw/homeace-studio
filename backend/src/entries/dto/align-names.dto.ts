import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from "class-validator";

import { ENTITY_ID } from "../../core/entityId";
import { ALIGN_NAMES_MAX } from "../../core/entries/alignNames";

/** An entity ID is short; longer is no entity ID HA would give. */
const ENTITY_ID_MAX_LENGTH = 255;
/** Names are only compared, never written from here: HA may hold longer ones than HomeAce lets you type. */
const NAME_MAX_LENGTH = 1_000;

/** One row of the card as the page showed it. */
export class AlignNameItemDto {
  @IsString()
  @MaxLength(ENTITY_ID_MAX_LENGTH)
  @Matches(ENTITY_ID)
  entityId!: string;

  /** The entry's name the page showed; nothing is written when HA has another one now. */
  @IsString()
  @MaxLength(NAME_MAX_LENGTH)
  name!: string;

  /** The name in the file the page showed; nothing is written when the file says another now. */
  @IsString()
  @MaxLength(NAME_MAX_LENGTH)
  alias!: string;
}

/** "Angleichen" (one row) and "Alle angleichen" (up to {@link ALIGN_NAMES_MAX} per request). */
export class AlignNamesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ALIGN_NAMES_MAX)
  @ValidateNested({ each: true })
  @Type(() => AlignNameItemDto)
  items!: AlignNameItemDto[];
}
