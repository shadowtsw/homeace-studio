import { computed, watch, type ComputedRef, type Ref } from "vue";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { BlueprintListRow, OwnVersionsView } from "@/services/blueprintsService";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";
import { plainCopy } from "@/utils/plainCopy";

/** The main file as it is now, when it is not what HomeAce wrote last. */
export type OutsideFile = { recipe: Recipe; hash: string };

/**
 * The main file of an own blueprint against its newest version (0.17.3, Fund 96): changed outside
 * HomeAce (File Editor …), "Jetzt" in the version dialog is the file, not the newest version, and
 * "Version N zurückholen" sets the file back to it, the newest too. Changed outside means the hash
 * of the file as HA hands it back now differs from the one HomeAce wrote last; unknown hashes say
 * nothing (as `isBehind`). Opening a version reads the file again: HA says nothing live when a
 * blueprint file changes.
 */
export function useOutsideFile({
  row,
  view,
  ownDraft,
  openVersion,
}: {
  row: ComputedRef<BlueprintListRow | null>;
  view: ComputedRef<OwnVersionsView | null>;
  ownDraft: ComputedRef<OwnDraft | null>;
  openVersion: Ref<number | null>;
}) {
  const blueprints = useBlueprintsStore();
  const own = useOwnBlueprintStore();

  const outsideFile = computed<OutsideFile | null>(() => {
    const read = blueprints.readOf(row.value);
    if (read?.status !== "ok" || !read.view.checked.isOk) return null;
    const hash = read.view.fileHash ?? null;
    const written = view.value?.fileHash ?? null;
    return hash && written && hash !== written ? { recipe: read.view.checked.recipe, hash } : null;
  });

  watch(
    () => openVersion.value !== null,
    (isOpen) => {
      if (isOpen && row.value) void blueprints.read(row.value, { force: true });
    },
  );

  /**
   * "Version N zurückholen": the draft takes that version. Changed outside, the draft starts from
   * the file as it is now first, so bringing back the newest version is a change; saving then keeps
   * the file's state as a version of its own, as for any save after a change outside.
   */
  function restoreInto({ number, recipe }: { number: number; recipe: Recipe }): void {
    const draft = ownDraft.value;
    if (!draft) return;
    const file = outsideFile.value;
    if (file) {
      draft.base = plainCopy(file.recipe);
      draft.baseHash = file.hash;
    }
    own.restoreInto(draft, { recipe, number });
  }

  return { outsideFile, restoreInto };
}
