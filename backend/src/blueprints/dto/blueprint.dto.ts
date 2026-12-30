import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from "class-validator";

import { CATEGORY_PATH_MAX_LENGTH } from "../../categories/categories.constants";
import { IsPlainName } from "../../common/pipes/is-plain-name";
import { IsPossibleEntityId } from "../../common/pipes/is-possible-entity-id";
import { IsWellFormedText } from "../../common/pipes/is-well-formed-text";
import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import { FLOW_NAME_MAX_LENGTH } from "../../editor/editor.constants";
import { REGISTRY_ID } from "../../entities/dto/entity.dto";
import { ICON_MAX_LENGTH } from "../../helpers/helpers.constants";
import { MaxLabels } from "../../labels/max-labels";
import {
  BLUEPRINT_DOMAINS,
  BLUEPRINT_PATH_MAX_LENGTH,
  BLUEPRINT_TEXT_MAX_LENGTH,
  WRITABLE_PATH,
} from "../blueprints.constants";
import { MAX_YAML_VALUE_BYTES } from "../blueprint-values";
import { COPY_LANGUAGES, type CopyLanguage } from "../own/frozen-copy";
import { NOTE_MAX_LENGTH } from "../own/own-history";

/** One installed blueprint, as HA lists it (`?domain=automation&path=homeace/motion_light.yaml`). */
export class BlueprintRefQuery {
  @IsIn(BLUEPRINT_DOMAINS)
  domain!: BlueprintDomain;

  @IsString()
  @IsNotEmpty()
  @MaxLength(BLUEPRINT_PATH_MAX_LENGTH)
  path!: string;
}

/** A blueprint text from outside: a file, a link the browser fetched, pasted text. */
export class CheckBlueprintDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(BLUEPRINT_TEXT_MAX_LENGTH)
  text!: string;
}

/** A value typed as YAML for an input without a field of its own (selector `object`). */
export class YamlValueDto {
  @IsString()
  @MaxLength(MAX_YAML_VALUE_BYTES)
  @IsWellFormedText()
  text!: string;
}

/** Values of a blueprint flow: input key → value. Checked by `cleanValues` and `buildForm`. */
export class BlueprintValuesDto {
  @IsObject()
  values!: Record<string, unknown>;
}

/** "Werte ändern" (A4): the values, and those the edits started from (0.17.3, Fund 65). */
export class ChangeBlueprintValuesDto extends BlueprintValuesDto {
  /**
   * The values as GET `…/values` returned them when the edits started; when HA's differ, someone
   * changed them meanwhile and nothing is saved. Compared only, never written.
   */
  @IsOptional()
  @IsObject()
  base?: Record<string, unknown>;
}

/** A new automation or script from an installed blueprint (A3), placed like a new flow (probe8). */
export class CreateFromBlueprintDto extends BlueprintValuesDto {
  @IsIn(BLUEPRINT_DOMAINS)
  domain!: BlueprintDomain;

  @IsString()
  @IsNotEmpty()
  @MaxLength(BLUEPRINT_PATH_MAX_LENGTH)
  path!: string;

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

  /** "mdi:…"; blank or missing: the default icon. */
  @IsOptional()
  @IsString()
  @MaxLength(ICON_MAX_LENGTH)
  icon?: string | null;

  /** An ID of HA's registry, as for `PATCH /api/entries/:entityId` (UpdateEntryDto). */
  @IsOptional()
  @IsString()
  @Matches(REGISTRY_ID)
  areaId?: string | null;

  /** IDs of HA's registry; HA writes label IDs without checking them. Something new: at most 50. */
  @IsOptional()
  @IsArray()
  @MaxLabels()
  @IsString({ each: true })
  @Matches(REGISTRY_ID, { each: true })
  labelIds?: string[];

  /** "Gleich einschalten": false switches a new automation off in the same request (not scripts). */
  @IsOptional()
  @IsBoolean()
  isOn?: boolean;
}

/** Automations listed to stay on the version so far; more than HA could hold is refused. */
const STAY_ON_MAX = 1_000;
const ENTITY_ID_MAX_LENGTH = 255;

/** A recipe the frontend sends; the worker checks it like a file (`checkRecipe`). */
export class OwnRecipeDto {
  @IsObject()
  recipe!: Record<string, unknown>;
}

/** An automation or script as its own blueprint can come from: `automation.bad_oben`. */
const FLOW_ENTITY_ID = /^(automation|script)\.[a-z0-9_]+$/;

/** A new own blueprint (scene B). */
export class CreateOwnBlueprintDto extends OwnRecipeDto {
  /**
   * The automation or script it was made from ("Blueprint daraus machen"); only that one may be
   * switched onto it afterwards.
   */
  @IsOptional()
  @IsString()
  @MaxLength(ENTITY_ID_MAX_LENGTH)
  @Matches(FLOW_ENTITY_ID)
  fromEntityId?: string;

  /** What it is for or what changed, plain text. */
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_MAX_LENGTH)
  note?: string;
}

/** An own blueprint's main file and the recipe of its next version. */
export class OwnPlanDto extends OwnRecipeDto {
  @IsIn(BLUEPRINT_DOMAINS)
  domain!: BlueprintDomain;

  @IsString()
  @Matches(WRITABLE_PATH)
  path!: string;

  /** What changed, plain text; counts for the size of all versions together. */
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_MAX_LENGTH)
  note?: string;
}

/** What saving the next version would do (`own/plan`). */
export class PlanOwnVersionDto extends OwnPlanDto {
  /** Ask HA whether it would load each automation with the new version and does so now. */
  @IsOptional()
  @IsBoolean()
  checkFlows?: boolean;
}

/** Versions saving may drop at most, as `own/plan` announced them. */
const ALLOW_DROP_MAX = 100;

/** The next version of an own blueprint (dialog "Für welche Automationen soll Version N gelten?"). */
export class UpdateOwnBlueprintDto extends OwnPlanDto {
  /**
   * The versions `own/plan` said would drop out for the size; saving drops no other one
   * (`409 BLUEPRINT_VERSIONS_DROP_CHANGED` instead).
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ALLOW_DROP_MAX)
  @IsInt({ each: true })
  @Min(1, { each: true })
  allowDrop?: number[];

  /**
   * `own/plan` said the main file was broken outside HomeAce (`isUnreadable`) and saving overwrites
   * it (`409 BLUEPRINT_OUTSIDE_UNREADABLE` otherwise).
   */
  @IsOptional()
  @IsBoolean()
  allowUnreadable?: boolean;

  /** Entity IDs that stay on the version so far. */
  @IsArray()
  @ArrayMaxSize(STAY_ON_MAX)
  @IsString({ each: true })
  @MaxLength(ENTITY_ID_MAX_LENGTH, { each: true })
  @IsPossibleEntityId({ each: true })
  stayOn!: string[];

  /** The UI language, for the texts of a frozen copy. */
  @IsOptional()
  @IsIn(COPY_LANGUAGES)
  language?: CopyLanguage;
}

/** Automations and scripts asked at once whether they run right now; more is refused. */
const RUNNING_MAX = 1_000;

/** Which of these flows are in a run right now (before saving ends it). */
export class RunningFlowsDto {
  @IsArray()
  @ArrayMaxSize(RUNNING_MAX)
  @IsString({ each: true })
  @MaxLength(ENTITY_ID_MAX_LENGTH, { each: true })
  @IsPossibleEntityId({ each: true })
  entityIds!: string[];
}

/** One version of an own blueprint (`?domain&path&number`). */
export class OwnVersionQuery extends BlueprintRefQuery {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  number!: number;
}

/**
 * "Rückgängig" after "Datei entfernen" (review finding R36-14): the frozen copy of a version of an
 * own main file is written again from the stored version.
 */
export class RestoreCopyDto extends BlueprintRefQuery {
  @IsInt()
  @Min(1)
  number!: number;

  /** The UI language, for the texts of the frozen copy. */
  @IsOptional()
  @IsIn(COPY_LANGUAGES)
  language?: CopyLanguage;
}

/**
 * "Auf Version N umstellen" with the values for that version ("Wert eintragen …"); `base` as for
 * "Werte ändern" (0.17.3, Fund 65).
 */
export class MoveFlowDto extends ChangeBlueprintValuesDto {
  @IsInt()
  @Min(1)
  number!: number;
}

/**
 * "Automation auf die Blueprint umstellen" (scene B, owner 08.12. "nur A"): a plain automation or
 * script runs from an own blueprint with these values afterwards.
 */
export class AdoptFlowDto extends BlueprintValuesDto {
  @IsIn(BLUEPRINT_DOMAINS)
  domain!: BlueprintDomain;

  @IsString()
  @IsNotEmpty()
  @MaxLength(BLUEPRINT_PATH_MAX_LENGTH)
  path!: string;

  /** It would run differently from now: only on an explicit confirmation. */
  @IsOptional()
  @IsBoolean()
  allowDifferent?: boolean;
}
