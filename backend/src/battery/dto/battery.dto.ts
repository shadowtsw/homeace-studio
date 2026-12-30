import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsIn,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

import { IsPlainName } from "../../common/pipes/is-plain-name";
import {
  MAX_LOW_PERCENT,
  MAX_RULE_VALUE_LENGTH,
  MAX_RULES,
  MIN_LOW_PERCENT,
  SILENT_HOURS,
} from "../battery.constants";
import { CATEGORY_PATH_MAX_LENGTH } from "../../categories/categories.constants";
import { FLOW_NAME_MAX_LENGTH } from "../../editor/editor.constants";
import { BATTERY_RULE_FIELD, type BatteryRuleField } from "../battery.model";
import { MAX_NOTIFY_TARGETS } from "../battery-notify.model";

/** Longer input is refused; the service keeps a cleaned, shorter text. */
const MAX_TYPE_INPUT_LENGTH = 200;

/** "Nicht überwachen" (false) or "Wieder überwachen" (true) for one device. */
export class BatteryWatchDto {
  @IsBoolean()
  watch!: boolean;
}

export class BatteryRuleDto {
  @IsIn(Object.values(BATTERY_RULE_FIELD))
  field!: BatteryRuleField;

  /** A label id, a device type key or an area id. */
  @IsString()
  @MaxLength(MAX_RULE_VALUE_LENGTH)
  value!: string;

  @IsIn([...SILENT_HOURS])
  hours!: number;
}

/** The whole battery settings at once (threshold and rules); battery types have their own call. */
export class BatterySettingsDto {
  @IsInt()
  @Min(MIN_LOW_PERCENT)
  @Max(MAX_LOW_PERCENT)
  lowPercent!: number;

  @IsIn([...SILENT_HOURS])
  restHours!: number;

  @IsArray()
  @ArrayMaxSize(MAX_RULES)
  @ValidateNested({ each: true })
  @Type(() => BatteryRuleDto)
  rules!: BatteryRuleDto[];
}

/** "Bei schwacher Batterie benachrichtigen"; the options are checked by normalizeNotifyOptions. */
export class BatteryNotifyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(FLOW_NAME_MAX_LENGTH)
  @IsPlainName()
  name!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATEGORY_PATH_MAX_LENGTH)
  @IsPlainName({ folder: "target" })
  categoryPath?: string | null;

  @IsObject()
  options!: Record<string, unknown>;
}

/** "Ziele ändern": the list is checked by targetsOf and against HA's services. */
export class BatteryNotifyTargetsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_NOTIFY_TARGETS)
  @IsObject({ each: true })
  targets!: Record<string, unknown>[];
}

export class BatteryTypeDto {
  /** Empty removes the own type; then Battery Notes counts again, if installed. */
  @IsString()
  @MaxLength(MAX_TYPE_INPUT_LENGTH)
  type!: string;
}
