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

/** What an empty list of conditions says; `isBlocking` when something after it never runs. */
export type AlwaysNote = { key: AlwaysNoteKey; isBlocking: boolean };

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
}: {
  block: DisplayBlock;
  branch: DisplayBranch;
  target: AddTarget;
}): AlwaysNote | null {
  if (target.section !== "condition") return null;
  const hasFallback = block.branches.some((item) => item.place?.kind === "fallback");
  const place = branch.place;
  if (place?.kind === "option") {
    const isBlocking = place.index < place.count - 1 || hasFallback;
    return { key: isBlocking ? ALWAYS_NOTE.optionBlocks : ALWAYS_NOTE.option, isBlocking };
  }
  const empty = emptyListNoteOf({ block, target });
  if (empty) return empty;
  // The list "Wenn" of a Wenn block: its path ends in `if` (a group inside it has `conditions`)
  if (target.listPath.at(-1) !== "if") return null;
  return {
    key: hasFallback ? ALWAYS_NOTE.ifThenNotElse : ALWAYS_NOTE.ifThen,
    isBlocking: hasFallback,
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
}: {
  block: DisplayBlock;
  target: AddTarget;
}): AlwaysNote | null {
  const last = target.listPath.at(-1);
  if (last === "while") return { key: ALWAYS_NOTE.repeatWhile, isBlocking: true };

  const group = groupOf(asRecord(block.raw));
  if (!group || last !== group.listKey) return null;
  const isNever = group.kind === "or";
  return { key: isNever ? ALWAYS_NOTE.groupNever : ALWAYS_NOTE.groupMet, isBlocking: isNever };
}

/**
 * The empty loops and groups in a block, at any depth, one note per kind: what a folded block keeps
 * visible at its head, like a value that is missing.
 */
export function emptyListNotesIn(block: DisplayBlock): AlwaysNote[] {
  const found = new Map<AlwaysNoteKey, AlwaysNote>();
  const visit = (item: DisplayBlock): void => {
    for (const branch of item.branches) {
      const target = branch.add[0];
      const note =
        branch.blocks.length === 0 && target ? emptyListNoteOf({ block: item, target }) : null;
      if (note) found.set(note.key, note);
      branch.blocks.forEach(visit);
    }
  };
  visit(block);

  return [...found.values()];
}
