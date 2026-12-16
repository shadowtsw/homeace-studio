import { defineStore } from "pinia";
import { ref } from "vue";

import type { GateProblem } from "@/core/blueprints/import/blueprintFormat";
import { checkBlueprintText, type BlueprintRef } from "@/services/blueprintsService";
import { blueprintKey } from "@/utils/blueprints/blueprintList";
import type { ShareTarget } from "@/utils/blueprints/shareBits";

/** The round trip of the text to share through the check of "Blueprint holen". */
export type ShareCheck =
  | { status: "checking" }
  | { status: "ok" }
  | { status: "refused"; problems: GateProblem[] }
  | { status: "failed"; error: unknown };

/**
 * "Blueprint teilen" (0.17, dummy version 85): the page in the detail column for one own blueprint.
 * What the user lets go on purpose ("So mitgeben") counts only while the page shows the same text:
 * leaving or a new saved state forgets it (owner 11.12., question C). The text goes through the
 * check of "Blueprint holen" first; copying and exporting wait for it.
 */
export const useBlueprintShareStore = defineStore("blueprintShare", () => {
  /** The blueprint the page is open for; null when closed. */
  const open = ref<(BlueprintRef & { key: string }) | null>(null);
  /** The text the decisions and the check belong to. */
  const text = ref("");
  /** IDs of the findings let go on purpose; `hidden` stands for those past the list's limit. */
  const kept = ref<Set<string>>(new Set());
  const check = ref<ShareCheck>({ status: "checking" });
  /** A jump to the recipe page ("Zur Zutat machen"), taken by the blueprint page once it shows. */
  const jump = ref<{ key: string; target: ShareTarget } | null>(null);
  /** Only the newest check counts (the page closed or the text changed meanwhile). */
  let lastCheck = 0;

  function start(target: BlueprintRef, sharedText: string): void {
    open.value = { domain: target.domain, path: target.path, key: blueprintKey(target) };
    jump.value = null;
    showText(sharedText);
  }

  /** A text other than the one decided on (a new saved state): decided anew, checked anew. */
  function showText(sharedText: string): void {
    if (sharedText === text.value && check.value.status !== "failed") return;
    text.value = sharedText;
    kept.value = new Set();
    void runCheck(sharedText);
  }

  async function runCheck(sharedText: string): Promise<void> {
    const run = ++lastCheck;
    check.value = { status: "checking" };
    try {
      const answer = await checkBlueprintText(sharedText);
      if (run !== lastCheck) return;
      check.value = answer.isOk
        ? { status: "ok" }
        : { status: "refused", problems: answer.problems };
    } catch (error) {
      if (run !== lastCheck) return;
      check.value = { status: "failed", error };
    }
  }

  function keep(id: string): void {
    kept.value = new Set([...kept.value, id]);
  }

  function undo(id: string): void {
    const next = new Set(kept.value);
    next.delete(id);
    kept.value = next;
  }

  function close(): void {
    lastCheck += 1;
    open.value = null;
    text.value = "";
    kept.value = new Set();
    check.value = { status: "checking" };
  }

  /** "Zur Zutat machen" / to the place: the page closes, the blueprint's page takes the jump. */
  function jumpTo(target: ShareTarget): void {
    const key = open.value?.key;
    close();
    if (key) jump.value = { key, target };
  }

  function takeJump(key: string): ShareTarget | null {
    if (jump.value?.key !== key) return null;
    const target = jump.value.target;
    jump.value = null;
    return target;
  }

  return { open, text, kept, check, jump, start, showText, keep, undo, close, jumpTo, takeJump };
});
