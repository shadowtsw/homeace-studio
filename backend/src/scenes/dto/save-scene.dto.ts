import { IsObject, IsOptional } from "class-validator";

import type { SceneValue } from "../scene.model";
import { SceneEntitiesDto } from "./scene-entities.dto";

/** What the scene sets, and what it set in HA when the edits started. */
export class SaveSceneDto extends SceneEntitiesDto {
  /**
   * The devices and values the edits started from, as `GET /api/scenes/:id` returned them (or as
   * the footer showed HA's newer ones). When HA's differ, the save is refused (409
   * `FLOW_CHANGED_IN_HA`); without it the save overwrites.
   */
  @IsOptional()
  @IsObject()
  base?: Record<string, SceneValue>;
}
