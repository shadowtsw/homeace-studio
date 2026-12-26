import type { BlueprintDomain } from "@/core/blueprints/import/blueprintFormat";
import type { Raw } from "@/core/blueprints/import/tree";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import type { BlueprintRef } from "@/services/blueprintsService";
import type { FlowOp } from "@/utils/blueprints/flowOps";
import type { OwnSending } from "@/utils/blueprints/ownSettle";
import type { TriggerIdRename } from "@/utils/blueprints/placeTriggerIds";

/** An ingredient made fixed: brought back with its key, name and words when a place opens again. */
export type Fixed = { ingredient: Ingredient; paths: string[] };

/** The fields of the card "Identität" (0.17, sharing question A). */
export type IdentityField = "name" | "description" | "author" | "sourceUrl";

/**
 * A draft of an own blueprint (0.17 scenes B, E, E2), or of a new one made from an automation. The
 * draft is the recipe; the page shows it as card and flow, and saving sends it as it is.
 */
export type OwnDraft = {
  /** The blueprint in HA; null while a new one is not saved yet. */
  target: BlueprintRef | null;
  /** As saved (or as made from the automation); the draft is dirty when it differs. */
  base: Recipe;
  recipe: Recipe;
  was: Record<string, Fixed>;
  /** Values of required ones, so they come back as default when made optional again. */
  fallbacks: Record<string, unknown>;
  /** Fixed values that still need one (a required ingredient without value made fixed). */
  missing: string[];
  ops: FlowOp[];
  /** How many of `ops` are in `base` already: changed on while it was saved (`openOps`). */
  savedOps?: number;
  /** Being saved right now. */
  sending?: OwnSending;
  /** "Version N zurückholen": the draft holds that version's content (E3 a). */
  restoredFrom?: number;
  /**
   * The hash of the file the draft started from (`BlueprintView.fileHash`): when the file holds
   * another one now (changed outside, or saved in a second tab), saving overwrites that (R36-1/2).
   */
  baseHash: string | null;
};

/** "Blueprint daraus machen": the draft and the automation it came from. */
export type FreshDraft = OwnDraft & {
  from: { entityId: string; name: string; domain: BlueprintDomain };
  /** The automation's flow as it was, for its values when it switches onto the blueprint. */
  originFlow: Raw;
  /** Where each value of the flow stood in `originFlow`; follows the steps (counter-review G14). */
  origins: Record<string, string>;
  /** Trigger IDs renamed since (Session 108, finding 4): its own steps still ask for the old ones. */
  idRenames: TriggerIdRename[];
  /**
   * The automation's value per key, the only source for switching over: things, opened fixed values
   * as the automation has them, places for own steps with its steps (0.17-Fund 15).
   */
  thingValues: Raw;
  /** Things that stay fixed everywhere: a formula names them so they cannot be replaced (review, 14). */
  skipped: string[];
  /** Saved: where; the page then offers to switch the automation onto it. */
  savedAs: BlueprintRef | null;
  isAdopted: boolean;
};
