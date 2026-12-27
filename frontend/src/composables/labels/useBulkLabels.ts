import { ref } from "vue";

import type { LabelTarget } from "@/composables/contextMenu/useStudioContextMenu";
import { useStudioStore } from "@/stores/studioStore";

/** The open label picker; `ids` null: the ticked rows, else the rows of a context menu. */
type OpenLabelPicker = Omit<LabelTarget, "ids"> & { ids: string[] | null };

/** The label picker of several rows: at the bulk bar for the ticked ones, or at a row's menu. */
export function useBulkLabels() {
  const studio = useStudioStore();
  const labelTarget = ref<OpenLabelPicker | null>(null);

  /** The labels button of the bulk bar: opens the picker there, or closes it. */
  function toggleBarLabels(kind: LabelTarget["kind"], bar: HTMLElement): void {
    labelTarget.value = labelTarget.value ? null : { kind, field: bar, ids: null };
  }

  function labelIds(target: Pick<OpenLabelPicker, "kind" | "ids">): string[] {
    if (target.ids) return target.ids;
    return [...(target.kind === "entries" ? studio.checkedIds : studio.checkedEntityIds)];
  }

  return { labelTarget, toggleBarLabels, labelIds };
}
