import { CATEGORY_FILTER } from "@/constants/entries";
import type { BlueprintListRow } from "@/services/blueprintsService";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useStudioStore } from "@/stores/studioStore";
import { blueprintKey, isUnusable } from "@/utils/blueprints/blueprintList";
import { scopeOf } from "@/utils/blueprints/fillCandidates";

/**
 * A blueprint of the list dropped onto a folder of the navigation (0.17-Fund 4), or picked under
 * "Aus Blueprint …": opens it and fills it in like "Verwenden", the folder (if any) already in the
 * card "Ort". Nothing reaches HA before "In HA anlegen". A blueprint HA cannot read or that fails
 * the check stays open and says why.
 *
 * With a folder it starts with "Überall" (owner 09.12.: „start ist überall“): the list shows
 * everything that fits, not what the folder holds; the folder is where the new entry goes. An area
 * on the left narrows it as usual, and the line under the search says so (0.17-Fund 7).
 */
export function useFillFrom() {
  const blueprints = useBlueprintsStore();
  const fillStore = useBlueprintFillStore();
  const studio = useStudioStore();

  /** The row of the list for a dragged key; null for anything the list does not hold. */
  function rowOf(key: string): BlueprintListRow | null {
    return blueprints.rows.find((row) => blueprintKey(row) === key) ?? null;
  }

  /** False when the filling did not start; after a failed read or check the blueprint is open. */
  async function fillFrom({
    key,
    categoryPath,
  }: {
    key: string;
    categoryPath: string | null;
  }): Promise<boolean> {
    const row = rowOf(key);
    if (!row || isUnusable(row) || fillStore.fill) return false;

    const target = { domain: row.domain, path: row.path };
    blueprints.pick(target);
    await blueprints.read(target);
    const read = blueprints.readOf(target);
    const checked = read?.status === "ok" ? read.view.checked : null;
    if (!checked?.isOk || fillStore.fill) return false;

    await fillStore.start({
      target,
      recipe: checked.recipe,
      blueprintName: row.name,
      categoryPath,
      areaId: null,
    });
    // A page like Blueprints already shows everything and stays where it is for afterwards
    if (categoryPath !== null && scopeOf(studio.category).kind !== "all") {
      studio.category = CATEGORY_FILTER.all;
    }
    return true;
  }

  return { fillFrom };
}
