import { IsNotEmpty, IsString, MaxLength } from "class-validator";

import { IsWellFormedText } from "../../common/pipes/is-well-formed-text";
import { MAX_TEMPLATE_LENGTH } from "../templates.constants";

/** Only the template: no variables, no entity, nothing HA would run beside rendering it. */
export class RenderTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TEMPLATE_LENGTH)
  @IsWellFormedText()
  template!: string;
}
