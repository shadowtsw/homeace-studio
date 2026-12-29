import { IsTrialId } from "../trials/trial-id";
import { SceneEntitiesDto } from "./scene-entities.dto";

/** What to show on the devices now, and the trial it belongs to. */
export class PreviewSceneDto extends SceneEntitiesDto {
  @IsTrialId()
  trialId?: string;
}
