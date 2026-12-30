import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from "class-validator";

import { CATEGORY_PATH_MAX_LENGTH } from "../../categories/categories.constants";
import { IsPlainName } from "../../common/pipes/is-plain-name";
import { IsPossibleEntityId } from "../../common/pipes/is-possible-entity-id";
import { OWN_ID_MAX_LENGTH } from "../../entities/dto/entity.dto";
import { KEY_MAX_LENGTH, MAX_MOVES_PER_BATCH } from "../entity-sorting.constants";

export class SortingMoveDto {
  /** Goes to HA (`categories.assign`) and into a log line when it fails: only an entity ID. */
  @IsString()
  @IsPossibleEntityId()
  entityId!: string;

  /** HA's own ID of the one the page listed (`SameEntriesService`); none for older pages. */
  @IsOptional()
  @IsString()
  @MaxLength(OWN_ID_MAX_LENGTH)
  registryId?: string;

  /** Target folder; null takes the entity out of its folder. */
  @ValidateIf((dto: SortingMoveDto) => dto.categoryPath !== null)
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATEGORY_PATH_MAX_LENGTH)
  @IsPlainName({ folder: "target" })
  categoryPath!: string | null;
}

export class SortingMovesDto {
  /** Chosen by the browser once per apply; all its batches share it. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(KEY_MAX_LENGTH)
  runId!: string;

  @IsArray()
  @ArrayMaxSize(MAX_MOVES_PER_BATCH)
  @ValidateNested({ each: true })
  @Type(() => SortingMoveDto)
  moves!: SortingMoveDto[];
}

export class SortingUndoDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(KEY_MAX_LENGTH)
  runId!: string;

  @IsArray()
  @ArrayMaxSize(MAX_MOVES_PER_BATCH)
  @IsString({ each: true })
  @IsPossibleEntityId({ each: true })
  entityIds!: string[];
}
