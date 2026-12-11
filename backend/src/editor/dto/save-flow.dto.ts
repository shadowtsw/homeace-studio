import { IsObject, IsOptional } from "class-validator";

export class SaveFlowDto {
  /**
   * The whole config of the automation or script, as the flow endpoint returned it plus the
   * user's edits. Fields the editor does not know must be sent back unchanged.
   */
  @IsObject()
  config!: Record<string, unknown>;

  /**
   * The config the edits started from, as the flow endpoint returned it (or as the footer showed
   * HA's newer one). When HA's config differs, the save is refused (409 `FLOW_CHANGED_IN_HA`);
   * without it the save overwrites.
   */
  @IsOptional()
  @IsObject()
  base?: Record<string, unknown>;
}
