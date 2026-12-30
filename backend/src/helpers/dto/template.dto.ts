import { Type } from "class-transformer";
import {
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from "class-validator";

import { CATEGORY_PATH_MAX_LENGTH } from "../../categories/categories.constants";
import { IsPlainName } from "../../common/pipes/is-plain-name";
import { TEMPLATE_MAX_LENGTH } from "../../core/sensors/templateCheck";
import { HELPER_NAME_MAX_LENGTH } from "../helpers.constants";
import { MAX_UNIT_LENGTH } from "../templates/template-form";
import { EDITABLE_TEMPLATE_KINDS, type EditableTemplateKind } from "../templates/template-kinds";

/** "temperature", "total_increasing": HA's names of device and state classes. */
const CLASS_PATTERN = /^[a-z0-9_]{1,40}$/;
const isSet = (_: unknown, value: unknown): boolean => value !== null && value !== undefined;

/**
 * A template helper's settings. Only these keys get through, and null clears a field; each value is
 * checked once more against what HA allows for the kind and device class (template-form.ts) before
 * anything is sent.
 */
export class TemplateSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(TEMPLATE_MAX_LENGTH)
  state?: string;

  @ValidateIf(isSet)
  @IsString()
  @Matches(CLASS_PATTERN)
  deviceClass?: string | null;

  @ValidateIf(isSet)
  @IsString()
  @Matches(CLASS_PATTERN)
  stateClass?: string | null;

  @ValidateIf(isSet)
  @IsString()
  @MaxLength(MAX_UNIT_LENGTH)
  unit?: string | null;
}

export class CreateTemplateDto {
  @IsIn(EDITABLE_TEMPLATE_KINDS)
  kind!: EditableTemplateKind;

  @IsString()
  @IsNotEmpty()
  @MaxLength(HELPER_NAME_MAX_LENGTH)
  @IsPlainName()
  name!: string;

  /** Folder to put the new helper in, e.g. "Haus/Klima"; omitted or null for none. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATEGORY_PATH_MAX_LENGTH)
  @IsPlainName({ folder: "target" })
  categoryPath?: string | null;

  @IsObject()
  @ValidateNested()
  @Type(() => TemplateSettingsDto)
  settings!: TemplateSettingsDto;
}

export class UpdateTemplateDto {
  /** Left out settings keep what HA has. */
  @IsObject()
  @ValidateNested()
  @Type(() => TemplateSettingsDto)
  settings!: TemplateSettingsDto;

  /**
   * The settings the edits started from, as `GET /api/helpers/:id/template` returned them (or as the
   * footer showed HA's newer ones); only compared, never saved. When HA's differ, the save is
   * refused (409 `FLOW_CHANGED_IN_HA`); without it the save overwrites.
   */
  @IsOptional()
  @IsObject()
  base?: Record<string, unknown>;
}

const SETTING_KEYS = ["state", "deviceClass", "stateClass", "unit"] as const;

/** A fresh object with only the settings the request named; nothing else of it goes on. */
export function templateSettingsFrom(dto: TemplateSettingsDto): Record<string, unknown> {
  const fresh: Record<string, unknown> = {};
  for (const key of SETTING_KEYS) {
    if (dto[key] !== undefined) fresh[key] = dto[key];
  }

  return fresh;
}
