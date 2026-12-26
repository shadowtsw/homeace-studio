import type { Recipe } from "@/core/blueprints/recipe/recipe";

/**
 * Why HA would not run it, found by HomeAce itself (HA saves it without a word): a helper where a
 * trigger reads the value (0.17.2, Fund 77), a run setting or another key beside the steps HA does
 * not take (0.17.3, Fund 79 and 93). `name`: the ingredient that gives it, else the blueprint's name;
 * `value`: the value as text, with the place below the setting in front ("stored_traces: -1").
 */
export type PlanWhy =
  | { kind: "fixedOnly"; name: string; reason: string }
  | { kind: "runSetting"; setting: RunSetting; value: string; name: string };

/** The keys beside the steps HomeAce checks itself (backend `run-settings.ts`). */
export type RunSetting =
  "mode" | "max" | "max_exceeded" | "trace" | "initial_state" | "icon" | "fields";

/**
 * A place of an automation whose own steps ask for trigger IDs, by the ingredient's key (0.17.3,
 * Session 140). `readsAny`: a formula there reads the ID without naming one.
 */
export type PlaceAsk = { key: string; ids: string[]; readsAny?: boolean };

/** An automation on the main file of an own blueprint whose places ask (`GET …/own/asks`). */
export type FlowAsks = { entityId: string; places: PlaceAsk[] };

/** One place of one automation that asks for trigger IDs, by names (the editor's form of it). */
export type OwnAsk = { flow: string; place: string; ids: string[]; readsAny: boolean };

/** What a new version means for one automation: required values it lacks, own ones without use. */
export type UpdatePlanRow = {
  entityId: string;
  missing: string[];
  unused: string[];
  /** Kinds of selector in the script's fields HA does not know (Fund 93): said, never refused. */
  unknownKinds?: string[];
  /** Asked with `checkFlows`: HA's reason it would not load it on the new version, else null. */
  refusal?: string | null;
  /** Asked with `checkFlows`: HA's reason it does not load it now, so it goes along; else null. */
  stuck?: string | null;
  /** With `refusal` when HomeAce found it itself: the browser says it in its own words. */
  why?: PlanWhy;
  /** Places whose own steps ask for an ID no trigger of the new version has (Session 140). */
  lostAsks?: PlaceAsk[];
};

/**
 * Before saving the next version; saves nothing. `rows`: one per automation on the main file.
 * `next`: the number it gets. `outside`: the number the file state gets when it was changed outside
 * HomeAce, else null. `dropping`: versions that drop out because all would grow too large.
 */
export type UpdatePlan = {
  rows: UpdatePlanRow[];
  next: number;
  outside: number | null;
  dropping: number[];
  /**
   * The same save again adds no version (backend `isSavedAlready`, with nobody staying): the newest
   * version, which holds this recipe and note already; `next` is that one, nothing drops. Null or
   * missing for a change to save (0.17.3, Fund 3).
   */
  unchanged?: number | null;
  /** The version the main file holds now; automations that stay keep this one. */
  current: number;
  /** The recipe the main file holds now: "Was sich ändert" compares with it when it moved on. */
  currentRecipe: Recipe | null;
  /** The main file's hash now; a draft read at another one is based on an older state. */
  fileHash: string | null;
  /** Changed outside HomeAce so that it cannot be read: saving overwrites it (review 16.12., 16). */
  isUnreadable: boolean;
  /**
   * A trigger's formula reads a name HA does not know when it triggers, where it fails every time
   * (0.17.3, Fund 86 and 101). `path`: "triggers.0", `kind`: "template". Saving is refused.
   */
  unknownName?: { name: string; path: string; kind: string } | null;
  /**
   * Other names HA does not know there (Fund 101): counted as empty (`fails` false), or failing
   * only where the formula gets to them in some states. Said before saving, never refused.
   */
  nameHints?: { name: string; path: string; kind: string; fails: boolean }[];
};

/** Saving the next version (`PUT …/own`) answers this beside the versions: null when it added one. */
export type OwnSaveAnswer = { unchanged: number | null };

/** The names alone, for a new own blueprint before it is saved (`POST …/own/names`, Fund 86). */
export type NameCheck = Required<Pick<UpdatePlan, "unknownName" | "nameHints">>;
