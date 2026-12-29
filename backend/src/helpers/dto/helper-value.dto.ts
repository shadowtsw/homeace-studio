import { Allow, IsIn } from "class-validator";

import { HELPER_VALUE_COMMANDS, type HelperValueCommand } from "../../core/helpers/helperValue";

export class HelperValueDto {
  /** What to do, never a service of HA; which kinds take it is checked in the service. */
  @IsIn(HELPER_VALUE_COMMANDS)
  command!: HelperValueCommand;

  /** The new value, by kind (docs/api.md); checked against HA's state in core `checkHelperValue`. */
  @Allow()
  value?: unknown;
}
