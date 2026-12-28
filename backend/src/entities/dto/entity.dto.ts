import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

import { IsPlainName } from "../../common/pipes/is-plain-name";
import { HELPER_NAME_MAX_LENGTH, ICON_MAX_LENGTH } from "../../helpers/helpers.constants";
import { MaxLabels } from "../../labels/max-labels";
import { PRECISION_MAX, PRECISION_MIN } from "../entity-properties";

/**
 * HA's IDs of areas and labels: lowercase words or a ULID; nothing else gets through. Also for
 * automations, scripts, scenes and helpers (UpdateEntryDto): the same fields of the same registry.
 */
export const REGISTRY_ID = /^[a-z0-9_]{1,128}$/i;
/** Longer than HA's own ID of a registry entry (32 characters); it is only compared. */
export const OWN_ID_MAX_LENGTH = 64;
/** HA's device classes ("garage_door"). */
const DEVICE_CLASS = /^[a-z_]{1,40}$/;
/** A full entity ID as HA has it; the service checks it exists. */
export const ENTITY_ID = /^[a-z0-9_]{1,64}\.[a-z0-9_]{1,255}$/;
/** Units are short ("kWh", "°C", "m³/h"); the service checks them against HA's list. */
const UNIT_MAX_LENGTH = 16;
const ALIASES_MAX = 20;
const NOTE_MAX_LENGTH = 2000;
/** One request changes at most this many entities, one after the other. */
export const BULK_MAX = 200;

/**
 * Changes to one entity in HA's entity registry. Every field is optional; missing ones stay. A blank
 * name or icon goes back to the default. Unknown fields are stripped by the global ValidationPipe.
 */
export class UpdateEntityDto {
  @IsOptional()
  @IsString()
  @MaxLength(HELPER_NAME_MAX_LENGTH)
  @IsPlainName()
  name?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(ICON_MAX_LENGTH)
  icon?: string | null;

  /** null: the device's area. */
  @IsOptional()
  @Matches(REGISTRY_ID)
  areaId?: string | null;

  @IsOptional()
  @IsArray()
  @MaxLabels({ forExisting: true })
  @Matches(REGISTRY_ID, { each: true })
  labelIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ALIASES_MAX)
  @IsString({ each: true })
  @MaxLength(HELPER_NAME_MAX_LENGTH, { each: true })
  // Only new ones need a plain name; the service compares with HA's list (requireNewNamesPlain)
  aliases?: string[];

  @IsOptional()
  @IsBoolean()
  isHidden?: boolean;

  @IsOptional()
  @IsBoolean()
  isDisabled?: boolean;

  /** "Show as"; null goes back to the integration's. Checked against HA's groups. */
  @IsOptional()
  @Matches(DEVICE_CLASS)
  deviceClass?: string | null;
}

/** Unit and decimal places; undefined leaves a value, null goes back to HA's. */
export class UpdateEntityDisplayDto {
  @IsOptional()
  @IsString()
  @MaxLength(UNIT_MAX_LENGTH)
  unit?: string | null;

  @IsOptional()
  @IsInt()
  @Min(PRECISION_MIN)
  @Max(PRECISION_MAX)
  precision?: number | null;
}

/** The area of the entity's device; the device comes from HA's registry, never from the request. */
export class DeviceAreaDto {
  /** null: no area. */
  @IsOptional()
  @Matches(REGISTRY_ID)
  areaId!: string | null;
}

export class UpdateEntityExtrasDto {
  @IsOptional()
  @IsBoolean()
  isFavorite?: boolean;

  /** Blank or null removes the note. */
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_MAX_LENGTH)
  note?: string | null;
}

/** What "several ticked" can change; only fields that make sense for many at once. */
export class BulkEntityChangesDto {
  /** null: the device's area. Set together with `useDeviceArea` to move devices instead. */
  @IsOptional()
  @Matches(REGISTRY_ID)
  areaId?: string | null;

  /**
   * For entities named like their device (no area of their own since HA 2026.11): change the device's
   * area instead. Without it these entities stay as they are and say why.
   */
  @IsOptional()
  @IsBoolean()
  useDeviceArea?: boolean;

  @IsOptional()
  @IsArray()
  @MaxLabels({ forExisting: true })
  @Matches(REGISTRY_ID, { each: true })
  addLabelIds?: string[];

  @IsOptional()
  @IsArray()
  @MaxLabels({ forExisting: true })
  @Matches(REGISTRY_ID, { each: true })
  removeLabelIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(ICON_MAX_LENGTH)
  icon?: string | null;

  @IsOptional()
  @IsBoolean()
  isHidden?: boolean;

  @IsOptional()
  @IsBoolean()
  isDisabled?: boolean;

  @IsOptional()
  @Matches(DEVICE_CLASS)
  deviceClass?: string | null;

  @IsOptional()
  @IsBoolean()
  isFavorite?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(NOTE_MAX_LENGTH)
  note?: string | null;
}

export class BulkEntitiesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(BULK_MAX)
  @ArrayUnique()
  @Matches(ENTITY_ID, { each: true })
  entityIds!: string[];

  /** HA's own ID of each (`SameEntriesService`), "" for one without. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(BULK_MAX)
  @IsString({ each: true })
  @MaxLength(OWN_ID_MAX_LENGTH, { each: true })
  registryIds?: string[];

  @IsObject()
  @ValidateNested()
  @Type(() => BulkEntityChangesDto)
  changes!: BulkEntityChangesDto;
}
