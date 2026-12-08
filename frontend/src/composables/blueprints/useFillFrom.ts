import type { BlueprintListRow } from "@/services/blueprintsService";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { blueprintKey, isUnusable } from "@/utils/blueprints/blueprintList";

/**
 * A blueprint of the list dropped onto a folder of the navigation (0.17-Fund 4), or picked under
 * "Aus Blueprint …": opens it and fills it in like "Verwenden", the folder (if any) already in the
 * card "Ort". Nothing reaches HA before "In HA anlegen". A blueprint HA cannot read or that fails
 * the check stays open and says why.
 */
export function useFillFrom() {
  const blueprints = useBlueprintsStore();
  const fillStore = useBlueprintFillStore();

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
    return true;
  }

  return { fillFrom };
}
