import { IsNotEmpty, IsString, MaxLength } from "class-validator";

import { IsWellFormedText } from "../../common/pipes/is-well-formed-text";
import { TEMPLATE_MAX_LENGTH } from "../../core/sensors/templateCheck";

/** Only the template: no variables, no entity, nothing HA would run beside rendering it. */
export class RenderTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEMPLATE_MAX_LENGTH)
  @IsWellFormedText()
  template!: string;
}
