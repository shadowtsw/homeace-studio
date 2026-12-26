import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength } from "class-validator";

import { ENTITY_ID_MAX_LENGTH } from "../../core/entityId";
import { SCENE_MAX_DEVICES } from "../scenes.constants";

export class RestoreSceneDto {
  /** Devices to bring back; omitted or empty for all of the scene's previewed devices. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(SCENE_MAX_DEVICES)
  @IsString({ each: true })
  @MaxLength(ENTITY_ID_MAX_LENGTH, { each: true })
  entityIds?: string[];
}
