import type { AddTarget, DisplayBlock, DisplayBranch } from "@/types/editor";
import { asRecord } from "@/utils/record";

import { groupOf } from "./toDisplayFlow/triggers";

/** Which words an empty list of conditions shows (keys under `flow.branch`). */
export const ALWAYS_NOTE = {
  option: "alwaysOption",
  optionBlocks: "alwaysOptionBlocks",
  ifThen: "alwaysIf",
  ifThenNotElse: "alwaysIfElse",
  repeatWhile: "alwaysWhile",
  groupNever: "emptyGroupNever",
  groupMet: "emptyGroupMet",
} as const;
export type AlwaysNoteKey = (typeof ALWAYS_NOTE)[keyof typeof ALWAYS_NOTE];

/**
 * What an empty list of conditions says; `isBlocking` when something after it never runs.
 * `isActiveOnly`: the list is not empty, everything in it is disabled (HA skips those, so it
 * counts as empty): the text then says "no active condition".
 */
export type AlwaysNote = { key: AlwaysNoteKey; isBlocking: boolean; isActiveOnly: boolean };

/**
 * A list counts as empty for HA when nothing in it is switched on: HA skips a disabled condition
 * as if it were not there (counter-review G3).
 */
export const isListInactive = (blocks: DisplayBlock[]): boolean =>
  blocks.every((item) => item.isDisabled);

/** The words that start the text of a note, as keys under `flow.branch`. */
export function noteLeadKey(note: AlwaysNote): string {
  const isGroup = note.key === ALWAYS_NOTE.groupNever || note.key === ALWAYS_NOTE.groupMet;
  if (isGroup) return note.isActiveOnly ? "leadNothingActive" : "leadEmpty";
  return note.isActiveOnly ? "leadNoActiveCondition" : "leadNoCondition";
}

/**
 * HA takes an empty list of conditions as met (0.17.0, Session 94): an option of "Auswählen"
 * without one is always taken, so the options after it and "Sonst" never run; a Wenn without one
 * always runs "Dann", never "Sonst". Said in the empty list itself, so a new option or Wenn shows
 * it until its first condition. Null for any other list.
 *
 * @example
 * alwaysNoteOf({ block: choose, branch: option1, target: option1.add[0] })
 * // → { key: "alwaysOptionBlocks", isBlocking: true } while an option 2 or "Sonst" follows
 */
export function alwaysNoteOf({
  block,
  branch,
  target,
  blocks,
}: {
  block: DisplayBlock;
  branch: DisplayBranch;
  target: AddTarget;
  /** What stands in the list; the note is for an empty list or one with nothing switched on. */
  blocks: DisplayBlock[];
}): AlwaysNote | null {
  if (target.section !== "condition" || !isListInactive(blocks)) return null;
  const isActiveOnly = blocks.length > 0;
  const hasFallback = block.branches.some((item) => item.place?.kind === "fallback");
  const place = branch.place;
  if (place?.kind === "option") {
    const isBlocking = place.index < place.count - 1 || hasFallback;
    const key = isBlocking ? ALWAYS_NOTE.optionBlocks : ALWAYS_NOTE.option;
    return { key, isBlocking, isActiveOnly };
  }
  const empty = emptyListNoteOf({ block, target, blocks });
  if (empty) return empty;
  // The list "Wenn" of a Wenn block: its path ends in `if` (a group inside it has `conditions`)
  if (target.listPath.at(-1) !== "if") return null;
  return {
    key: hasFallback ? ALWAYS_NOTE.ifThenNotElse : ALWAYS_NOTE.ifThen,
    isBlocking: hasFallback,
    isActiveOnly,
  };
}

/**
 * What HA does with an empty list of a loop or a group (Session 101, review of Session 100):
 * "Wiederholen solange" without a condition repeats until HA stops it after 10,000 rounds; an empty
 * "Eines davon" is never met, an empty "Alle davon" / "Keines davon" always. "Wiederholen bis"
 * without a condition runs once, as it should, and says nothing. Null for any other list.
 */
export function emptyListNoteOf({
  block,
  target,
  blocks,
}: {
  block: DisplayBlock;
  target: AddTarget;
  blocks: DisplayBlock[];
}): AlwaysNote | null {
  if (!isListInactive(blocks)) return null;
  const isActiveOnly = blocks.length > 0;
  const last = target.listPath.at(-1);
  if (last === "while") return { key: ALWAYS_NOTE.repeatWhile, isBlocking: true, isActiveOnly };

  const group = groupOf(asRecord(block.raw));
  if (!group || last !== group.listKey) return null;
  const isNever = group.kind === "or";
  const key = isNever ? ALWAYS_NOTE.groupNever : ALWAYS_NOTE.groupMet;
  return { key, isBlocking: isNever, isActiveOnly };
}

/**
 * The empty loops and groups in a block, at any depth, one note per kind: what a folded block keeps
 * visible at its head, like a value that is missing. A disabled block says nothing, nor does
 * anything under it: HA skips it.
 */
export function emptyListNotesIn(block: DisplayBlock): AlwaysNote[] {
  const found = new Map<AlwaysNoteKey, AlwaysNote>();
  const visit = (item: DisplayBlock): void => {
    if (item.isDisabled) return;
    for (const branch of item.branches) {
      const target = branch.add[0];
      const note = target ? emptyListNoteOf({ block: item, target, blocks: branch.blocks }) : null;
      // A plain empty list wins over one that only holds disabled things
      if (note && (note.isActiveOnly ? !found.has(note.key) : true)) found.set(note.key, note);
      branch.blocks.forEach(visit);
    }
  };
  visit(block);

  return [...found.values()];
}
