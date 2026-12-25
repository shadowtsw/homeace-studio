import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import type { VersionUser } from "../../versions/versions.model";
import type { ValueWarning } from "../blueprint-flows.model";
import type { BlueprintSummary } from "../blueprints.model";
import type { BlueprintRef } from "../repositories/blueprint.repository";
import type { SilentRefusal } from "../silent-refusals";
import type { NameHint, UnknownName } from "../trigger-names";
import type { CopyLanguage } from "./frozen-copy";
import type { PlaceAsk } from "./own-asks";
import type { OwnVersionSource } from "./own-history";

/** What the service of own blueprints takes and answers (OwnBlueprintsService, docs/api.md). */

/** One version as the tab "Versionen" lists it (E3 a). */
export type OwnVersionRow = {
  number: number;
  at: string;
  note: string;
  user?: VersionUser;
  /** The file in HA that holds it: the main file for the newest, else its frozen copy, else null. */
  path: string | null;
  /** Automations and scripts running on it, by entity ID. */
  users: string[];
  /** "outside": the main file as found, changed outside HomeAce. */
  source?: OwnVersionSource;
  /** Built from a file in HA (Fund 119): when it was saved is not known, `at` is only the order. */
  isTimeUnknown?: true;
};

/** A frozen copy another app froze: its version there and its file. */
export type ForeignCopy = { number: number; path: string };

export type OwnVersionsView = {
  domain: BlueprintDomain;
  path: string;
  versions: OwnVersionRow[];
  /** Older versions dropped out because all together grew too large. */
  isTrimmedForSize: boolean;
  /** Built from the frozen copies in HA (Fund 118): older versions without a file are not known. */
  isRebuilt: boolean;
  /**
   * Frozen copies of this blueprint in HA that its history here does not hold: another app froze
   * them (Fund 118, `isForeign`), oldest first. Read only; the tab "Versionen" names them.
   */
  foreignCopies: ForeignCopy[];
  /** The main file as HomeAce wrote it last: what a draft stands on that was just saved. */
  fileHash: string | null;
};

/**
 * The answer of saving the next version (`PUT …/own`). `unchanged`: the same save again added no
 * version (`isSavedAlready`), the newest one already holds it; null when a version was added.
 */
export type OwnSaved = OwnVersionsView & { unchanged: number | null };

/** A new own blueprint: its list row, and the file as written (see `OwnVersionsView`). */
export type OwnCreated = BlueprintSummary & Pick<OwnVersionsView, "fileHash">;

/**
 * What saving the next version means (dialog "Für welche Automationen soll Version N gelten?" and
 * the save line), before anything is saved.
 */
export type UpdatePlan = {
  /** One row per automation on the main file. */
  rows: UpdatePlanRow[];
  /** The number the change will get; the newest one when the save adds none (`unchanged`). */
  next: number;
  /**
   * Saving the same recipe and note again adds no version (`isSavedAlready`, nobody staying): the
   * newest version, which holds them already, and nothing drops out. Null for a change to save.
   */
  unchanged: number | null;
  /**
   * The main file was changed outside HomeAce: it is kept first as this version (`next` - 1), and
   * automations staying on the version so far keep this one. Null when it is as HomeAce wrote it.
   */
  outside: number | null;
  /** Versions that drop out because all together would grow too large, oldest first. */
  dropping: number[];
  /**
   * The version the main file holds now: `outside` when it was changed outside, else the newest
   * saved one. Automations staying on the version so far keep this one (R36-2: a second tab may
   * have saved meanwhile).
   */
  current: number;
  /** The recipe the main file holds now, for "Was sich ändert" against it (R36-1). */
  currentRecipe: Recipe | null;
  /**
   * The hash of the main file now, as `GET /blueprints/read` hands it out: a draft read at another
   * hash is based on an older state, and saving it overwrites what changed since.
   */
  fileHash: string | null;
  /** Changed outside HomeAce so that it cannot be read: saving overwrites it, kept as no version. */
  isUnreadable: boolean;
  /** A trigger's formula reads a name HA does not know there: saving is refused (0.17.3, Fund 86). */
  unknownName: UnknownName | null;
  /** Names HA does not know that do not stop saving, said before it (0.17.3, Fund 101). */
  nameHints: NameHint[];
};

/** The main file as found: `outside` when it was changed outside HomeAce since it wrote it. */
export type MainNow = { outside: Recipe | null; hash: string | null; isUnreadable: boolean };

/** What saving a new version means for one automation on the main file (dialog "Version N"). */
export type UpdatePlanRow = {
  entityId: string;
  /** Required ingredients of the new version it has no value for: it would stand still. */
  missing: string[];
  /** Own values for ingredients the new version no longer has: they lose their effect. */
  unused: string[];
  /**
   * Kinds of selector in the script's `fields` HA does not know (`HA_SELECTOR_KINDS` of 2026.12):
   * HA would not set it up. Said in the row, never refused (0.17.3, Fund 93); missing when none.
   */
  unknownKinds?: string[];
  /** With `checkFlows`: HA's reason it would not load it on the new version, else null. */
  refusal?: string | null;
  /**
   * When `refusal` is a rule HomeAce found itself (HA keeps silent about it): which, so the browser
   * says it in its own words (0.17.3, Fund 79 and 83). Missing for HA's own reasons.
   */
  why?: SilentRefusal;
  /**
   * With `checkFlows`: HA's reason it does not load it on the version so far, else null. It stands
   * still and cannot stay, so it goes along whatever the new version makes of it.
   */
  stuck?: string | null;
  /**
   * Places whose own steps ask for an ID a trigger has now and none has in the new version: they
   * run now and never after (0.17.3, Session 140). Missing when there is none.
   */
  lostAsks?: PlaceAsk[];
};

/** An automation on an older version: what moving it onto the newest would mean (E3 c). */
export type BehindRow = UpdatePlanRow & {
  /** The version it runs on now. */
  number: number;
};

export type CreateOwnOptions = {
  recipe: unknown;
  note?: string;
  /** The automation or script it was made from; only that one may be switched onto it. */
  fromEntityId?: string;
  user?: VersionUser;
};

export type PlanOwnOptions = BlueprintRef & {
  recipe: unknown;
  note?: string;
  /** Ask HA about every automation as well (`refusal`, `stuck`): for the dialog, not while typing. */
  checkFlows?: boolean;
  user?: VersionUser;
};

export type UpdateOwnOptions = BlueprintRef & {
  recipe: unknown;
  note?: string;
  /** Automations that stay on the version so far; they move onto its frozen copy first. */
  stayOn: string[];
  /** Versions `plan` announced to drop for the size; no other one may. */
  allowDrop: number[];
  /** The plan said the main file cannot be read and saving overwrites it (`isUnreadable`). */
  allowUnreadable?: boolean;
  language: CopyLanguage;
  user?: VersionUser;
};

export type MoveFlowOptions = {
  entityId: string;
  /** A newer version than the one it runs on. */
  number: number;
  values: unknown;
  /** The values the edits started from; HA has others: nothing moved (Fund 65, like "Werte ändern"). */
  base?: unknown;
  user?: VersionUser;
};

export type AdoptFlowOptions = BlueprintRef & {
  entityId: string;
  values: unknown;
  /** Confirmed on purpose that it runs differently from now. */
  allowDifferent: boolean;
  user?: VersionUser;
};

export type AdoptedFlow = {
  warnings: ValueWarning[];
  /** It runs exactly as before. */
  isSame: boolean;
};

export type MovedFlow = {
  warnings: ValueWarning[];
  /** The frozen copy it left when no automation uses it any more: offer to remove it (E3 d). */
  unusedCopy: string | null;
};
