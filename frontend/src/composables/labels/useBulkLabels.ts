import { ref } from "vue";

import type { LabelTarget } from "@/composables/contextMenu/useStudioContextMenu";
import { useStudioStore } from "@/stores/studioStore";

/** The open label picker; `ids` null: the ticked rows, else the rows of a context menu. */
type OpenLabelPicker = Omit<LabelTarget, "ids"> & { ids: string[] | null };

export type LabelPickerRows = {
  entityIds: string[];
  /**
   * The ticked rows, not the ones of a context menu: ticks stay with their entry by themselves
   * (`useHeldRows`), so each is the one the lists have under its entity ID now (Fund 139).
   */
  isTicked: boolean;
};

/** The label picker of several rows: at the bulk bar for the ticked ones, or at a row's menu. */
export function useBulkLabels() {
  const studio = useStudioStore();
  const labelTarget = ref<OpenLabelPicker | null>(null);

  /** The labels button of the bulk bar: opens the picker there, or closes it. */
  function toggleBarLabels(kind: LabelTarget["kind"], bar: HTMLElement): void {
    labelTarget.value = labelTarget.value ? null : { kind, field: bar, ids: null };
  }

  /** Where the picker stands and whose labels it shows (`LabelPickerRows`). */
  function pickerFor({
    kind,
    field,
    ids,
  }: OpenLabelPicker): { field: HTMLElement } & LabelPickerRows {
    const ticked = kind === "entries" ? studio.checkedIds : studio.checkedEntityIds;
    return { field, entityIds: ids ?? [...ticked], isTicked: ids === null };
  }

  return { labelTarget, toggleBarLabels, pickerFor };
}
