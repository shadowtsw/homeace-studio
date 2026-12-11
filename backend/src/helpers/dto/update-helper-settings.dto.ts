import { IsObject, IsOptional } from "class-validator";

export class UpdateHelperSettingsDto {
  /** Type-specific settings like for creating; checked per type in the service (helper-payload.ts). */
  @IsObject()
  settings!: Record<string, unknown>;

  /**
   * The settings the edits started from, as `GET /api/helpers/:id/settings` returned them (or as
   * the footer showed HA's newer ones). When HA's differ, the save is refused (409
   * `FLOW_CHANGED_IN_HA`); without it the save overwrites.
   */
  @IsOptional()
  @IsObject()
  base?: Record<string, unknown>;
}
