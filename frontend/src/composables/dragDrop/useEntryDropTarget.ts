import { ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { DRAG_KIND, refusalKeyOf, type DropZone } from "./useDragSession";

type DropTarget = {
  /** True while an entry or entity it takes is over the target, for the highlight. */
  isDropOver: Ref<boolean>;
  /** For `v-drop-zone`. */
  zone: DropZone;
};

export type UseEntryDropTargetOptions = {
  /** The chip's text, "Loslassen: kommt nach „Haus“"; `count` rows come along. */
  text: (count: number) => string;
  /** Called with the entity ID when an entry is dropped here. */
  onEntryDropped: (entityId: string) => void;
  /**
   * Called for a plain entity (light, sensor …); without it, they are not taken (areas, for
   * example), and `plainRefusal` says why.
   */
  onPlainEntityDropped?: (entityId: string) => void;
  plainRefusal?: () => string;
  /**
   * A blueprint of the list (0.17-Fund 4), by its key: fill it in, landing here. Only folders
   * pass it; everywhere else a blueprint is refused in grey.
   */
  blueprint?: { text: () => string; onDropped: (key: string) => void };
};

/**
 * A folder or area: takes dragged list entries, and plain entities when it can. Folders dragged
 * to be sorted pass through (`useFolderDrag`).
 */
export function useEntryDropTarget({
  text,
  onEntryDropped,
  onPlainEntityDropped,
  plainRefusal,
  blueprint,
}: UseEntryDropTargetOptions): DropTarget {
  const { t } = useI18n();
  const isDropOver = ref(false);

  const zone: DropZone = {
    over(drag) {
      if (drag.kind === DRAG_KIND.blueprint && blueprint) {
        isDropOver.value = true;
        return { text: blueprint.text(), isOk: true, isSingle: true };
      }
      // A device ID is never an entity ID, a blueprint key never an entry: refused by name
      const refusal = refusalKeyOf(drag.kind);
      if (refusal) {
        isDropOver.value = false;
        return { text: t(refusal), isOk: false, isSingle: true };
      }
      // Folders sort elsewhere; a blueprint place belongs to its recipe only
      if (drag.kind === DRAG_KIND.folder || drag.kind === DRAG_KIND.place) return null;
      if (drag.kind === DRAG_KIND.entity && !onPlainEntityDropped) {
        isDropOver.value = false;
        return plainRefusal ? { text: plainRefusal(), isOk: false } : null;
      }
      isDropOver.value = true;
      return { text: text(drag.ids.length), isOk: true };
    },
    leave() {
      isDropOver.value = false;
    },
    drop(drag) {
      isDropOver.value = false;
      if (drag.kind === DRAG_KIND.blueprint) blueprint?.onDropped(drag.id);
      else if (drag.kind === DRAG_KIND.entity) onPlainEntityDropped?.(drag.id);
      // Only an entry is moved; any other kind never reaches the move
      else if (drag.kind === DRAG_KIND.entry) onEntryDropped(drag.id);
    },
  };

  return { isDropOver, zone };
}
