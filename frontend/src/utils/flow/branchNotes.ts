import type { AddTarget, DisplayBlock, DisplayBranch } from "@/types/editor";

/** Which words an empty list of conditions shows (keys under `flow.branch`). */
export const ALWAYS_NOTE = {
  option: "alwaysOption",
  optionBlocks: "alwaysOptionBlocks",
  ifThen: "alwaysIf",
  ifThenNotElse: "alwaysIfElse",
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
  // The list "Wenn" of a Wenn block: its path ends in `if` (a group inside it has `conditions`)
  if (target.listPath.at(-1) !== "if") return null;
  return {
    key: hasFallback ? ALWAYS_NOTE.ifThenNotElse : ALWAYS_NOTE.ifThen,
    isBlocking: hasFallback,
  };
}
