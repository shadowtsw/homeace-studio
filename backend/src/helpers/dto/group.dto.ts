import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from "class-validator";

import { CATEGORY_PATH_MAX_LENGTH } from "../../categories/categories.constants";
import { IsPlainName } from "../../common/pipes/is-plain-name";
import { MAX_GROUP_MEMBERS } from "../groups/group-form";
import { GROUP_KINDS, type GroupKind } from "../groups/group-kinds";
import { HELPER_NAME_MAX_LENGTH } from "../helpers.constants";
import { ENTITY_ID, ENTITY_ID_PATTERN_SOURCE } from "../../core/entityId";

/** An entity ID, or the registry ID HA may have stored for a member (kept as it is). */
const MEMBER_PATTERN = new RegExp(`^(?:${ENTITY_ID_PATTERN_SOURCE}|[0-9a-f]{32})$`);
const MEMBER_MAX_LENGTH = 255;
/** "sum", "mean", "first_available" …; the form's own list decides. */
const SUM_KIND_MAX_LENGTH = 32;

/**
 * A group's settings. Only these keys get through; each is checked once more against HA's form of
 * this group (group-form.ts) before anything is sent.
 */
export class GroupSettingsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_GROUP_MEMBERS)
  @IsString({ each: true })
  @MaxLength(MEMBER_MAX_LENGTH, { each: true })
  @Matches(MEMBER_PATTERN, { each: true })
  members?: string[];

  @IsOptional()
  @IsBoolean()
  hideMembers?: boolean;

  @IsOptional()
  @IsBoolean()
  all?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(SUM_KIND_MAX_LENGTH)
  type?: string;

  @IsOptional()
  @IsBoolean()
  ignoreNonNumeric?: boolean;
}

export class CreateGroupDto {
  @IsIn(GROUP_KINDS)
  kind!: GroupKind;

  @IsString()
  @IsNotEmpty()
  @MaxLength(HELPER_NAME_MAX_LENGTH)
  @IsPlainName()
  name!: string;

  /** Folder to put the new group in, e.g. "Haus/Licht"; omitted or null for none. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(CATEGORY_PATH_MAX_LENGTH)
  @IsPlainName({ folder: "target" })
  categoryPath?: string | null;

  @IsObject()
  @ValidateNested()
  @Type(() => GroupSettingsDto)
  settings!: GroupSettingsDto;
}

export class UpdateGroupDto {
  /** Left out settings keep what HA has. */
  @IsObject()
  @ValidateNested()
  @Type(() => GroupSettingsDto)
  settings!: GroupSettingsDto;

  /** Members taken out of a group with "hide members" on that should be seen again. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_GROUP_MEMBERS)
  @IsString({ each: true })
  @MaxLength(MEMBER_MAX_LENGTH, { each: true })
  @Matches(ENTITY_ID, { each: true })
  showAgain?: string[];

  /**
   * The settings the edits started from, as `GET /api/helpers/:id/group` returned them (or as the
   * footer showed HA's newer ones); only compared, never saved. When HA's differ, the save is
   * refused (409 `FLOW_CHANGED_IN_HA`); without it the save overwrites.
   */
  @IsOptional()
  @IsObject()
  base?: Record<string, unknown>;
}
