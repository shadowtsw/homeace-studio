import { ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { DRAG_KIND, type DropZone } from "./useDragSession";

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
}: UseEntryDropTargetOptions): DropTarget {
  const { t } = useI18n();
  const isDropOver = ref(false);

  const zone: DropZone = {
    over(drag) {
      // A device ID is never an entity ID: refused by name, never passed on
      if (drag.kind === DRAG_KIND.device) {
        isDropOver.value = false;
        return { text: t("drag.why.deviceOnlyTile"), isOk: false, isSingle: true };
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
      if (drag.kind === DRAG_KIND.device) return;
      if (drag.kind === DRAG_KIND.entity) onPlainEntityDropped?.(drag.id);
      else onEntryDropped(drag.id);
    },
  };

  return { isDropOver, zone };
}
