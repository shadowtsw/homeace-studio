import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from "class-validator";

import { IsPlainName } from "../../common/pipes/is-plain-name";
import { ENTITY_ID, OWN_ID_MAX_LENGTH } from "../../entities/dto/entity.dto";
import { CATEGORY_PATH_MAX_LENGTH, ENTITY_MOVE_MAX } from "../categories.constants";

/** Several plain entities into one folder, or out of their folders (`POST /api/entities/move`). */
export class MoveEntitiesDto {
  /** Full entity IDs, each once; the service asks HA for every one of them again. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ENTITY_MOVE_MAX)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(ENTITY_ID, { each: true })
  entityIds!: string[];

  /** HA's own ID of each (`SameEntriesService`), "" for one without. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ENTITY_MOVE_MAX)
  @IsString({ each: true })
  @MaxLength(OWN_ID_MAX_LENGTH, { each: true })
  registryIds?: string[];

  /** Target folder like "Haus/Terrasse"; null takes them out of their folders. */
  @ValidateIf((dto: MoveEntitiesDto) => dto.categoryPath !== null)
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATEGORY_PATH_MAX_LENGTH)
  @IsPlainName({ folder: "target" })
  categoryPath!: string | null;
}
