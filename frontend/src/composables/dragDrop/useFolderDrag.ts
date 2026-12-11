import { ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { parentOf } from "@/utils/categories/folderOrder";

import { DRAG_KIND, DROP_READY, pressToDrag, type DragLook, type DropZone } from "./useDragSession";

type UseFolderDragOptions = {
  /** The folder of this tree node. */
  path: Ref<string>;
  /** What the chip shows while this folder is dragged. */
  look: () => DragLook;
  /** It cannot be dragged now (its name is an input). */
  isLocked: () => boolean;
  /** What else may be dropped on the folder (entries, plain entities). */
  entryZone: DropZone;
  /** A sibling folder was dropped before or after this one. */
  onReorder: (options: { moved: string; target: string; isBefore: boolean }) => void;
};

/**
 * Sorting folders by dragging in the tree: a folder can be dropped before or after one of its
 * siblings. Everything else dragged over a folder (entries, entities) goes to `entryZone`.
 */
export function useFolderDrag({
  path,
  look,
  isLocked,
  entryZone,
  onReorder,
}: UseFolderDragOptions) {
  const { t } = useI18n();
  /** Where a dragged sibling folder would land: a line above or below this one. */
  const sortDrop = ref<"before" | "after" | null>(null);

  function press(event: PointerEvent): void {
    if (isLocked()) return;
    pressToDrag(event, () => ({
      kind: DRAG_KIND.folder,
      id: path.value,
      ids: [path.value],
      look: look(),
    }));
  }

  /** Only a sibling can be sorted here, not the folder itself. */
  function isSortableHere(moved: string): boolean {
    return moved !== path.value && parentOf(moved) === parentOf(path.value);
  }

  const zone: DropZone = {
    // From the start of a folder drag: its siblings light up, other levels step back
    ready(drag) {
      if (drag.kind !== DRAG_KIND.folder) return entryZone.ready(drag);
      if (drag.id === path.value) return DROP_READY.none;

      return isSortableHere(drag.id) ? DROP_READY.ok : DROP_READY.no;
    },
    over(drag, point) {
      if (drag.kind !== DRAG_KIND.folder) return entryZone.over(drag, point);

      sortDrop.value = null;
      if (drag.id === path.value) return null;
      if (!isSortableHere(drag.id)) return { text: t("drag.why.sortLevel"), isOk: false };

      const box = point.zone.getBoundingClientRect();
      const isUpperHalf = point.y < box.top + box.height / 2;
      sortDrop.value = isUpperHalf ? "before" : "after";
      return { text: t(isUpperHalf ? "drag.sortBefore" : "drag.sortAfter"), isOk: true };
    },
    leave() {
      sortDrop.value = null;
      entryZone.leave?.();
    },
    drop(drag, point) {
      if (drag.kind !== DRAG_KIND.folder) {
        entryZone.drop(drag, point);
        return;
      }
      const position = sortDrop.value;
      sortDrop.value = null;
      if (position && isSortableHere(drag.id)) {
        onReorder({ moved: drag.id, target: path.value, isBefore: position === "before" });
      }
    },
  };

  return { sortDrop, press, zone };
}
