import type { BlockSection, ConfigPath, DisplayBlock } from "./editor";

/**
 * Where a block stands and what its branches are: the lists that take new blocks and, for the
 * options of "Auswählen" and "Sonst", where a branch can be moved or removed (0.17.0, Fund 39).
 */

export type BlockPosition = { listPath: ConfigPath; index: number; count: number };

/**
 * A list new blocks can be added to, e.g. the "then" actions of an if. `label` names one of two
 * lists in one branch ("Bedingungen", "Aktionen" of an option, Fund 40).
 */
export type AddTarget = { section: BlockSection; listPath: ConfigPath; label?: string };

/** What a branch is in its block, so its head can move or remove it (0.17.0, Fund 39). */
export type BranchPlace =
  | { kind: "option"; listPath: ConfigPath; index: number; count: number }
  | { kind: "fallback"; path: ConfigPath };

/** A branch a block can get (0.17.0, Fund 39): one more option, or "Sonst" (`default`, `else`). */
export type BranchAdd =
  { kind: "option"; listPath: ConfigPath; number: number } | { kind: "fallback"; path: ConfigPath };

export type DisplayBranch = {
  label: string;
  blocks: DisplayBlock[];
  /** Lists of this branch that take new blocks (a choose option has conditions and actions). */
  add: AddTarget[];
  /** Set where the branch can be moved or removed: an option, or "Sonst". */
  place?: BranchPlace;
};
