import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from "class-validator";

import { CATEGORY_PATH_MAX_LENGTH } from "../../categories/categories.constants";
import { IsPlainName } from "../../common/pipes/is-plain-name";
import { SWITCH_ID_PATTERN } from "../switch-as/switch-as-form";
import { SWITCH_AS_KINDS, type SwitchAsKind } from "../switch-as/switch-as-kinds";

/** HA's entity IDs: domain, dot, object ID; "switch." plus at most 255. */
const SWITCH_ID_MAX_LENGTH = 262;

/**
 * "Schalter als …": only these keys get through (the global pipe strips others). The service checks
 * each once more against HA's registry and HA's form before anything is sent.
 */
export class CreateSwitchAsDto {
  @IsString()
  @MaxLength(SWITCH_ID_MAX_LENGTH)
  @Matches(SWITCH_ID_PATTERN)
  switchId!: string;

  @IsIn(SWITCH_AS_KINDS)
  kind!: SwitchAsKind;

  /** "Zustand umkehren": only a real boolean, and true only for cover, lock and valve. */
  @IsBoolean()
  invert!: boolean;

  /** Folder for the new helper, e.g. the switch's; omitted or null for none. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATEGORY_PATH_MAX_LENGTH)
  @IsPlainName({ folder: "target" })
  categoryPath?: string | null;
}
