import { ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { DRAG_KIND, DROP_READY, refusalKeyOf, type DropZone } from "./useDragSession";
import type { DropSign } from "./useFlowEntityDrop";

type UseSignZoneOptions = {
  /** What a drop does here, or why not; null while no entity is dragged. */
  sign: Ref<DropSign | null>;
  /** Called only when the sign says it fits. */
  drop: () => void | Promise<void>;
};

/**
 * A drop place with one sign at its head (the devices of a scene, the members of a group). While
 * the pointer is over it (`isPointerOver`), the sign shows and the card at the pointer carries
 * the same words in the same colour; it takes only the grabbed row, never the ticked ones.
 */
export function useSignZone({ sign, drop }: UseSignZoneOptions) {
  const { t } = useI18n();
  /** The pointer is over it and it fits: the outline turns solid. */
  const isDropOver = ref(false);
  /** The pointer is over it: only then the sign shows, and the card says the same. */
  const isPointerOver = ref(false);

  function reset(): void {
    isDropOver.value = false;
    isPointerOver.value = false;
  }

  const zone: DropZone = {
    // The look of the place is there from the start of the drag (the sign reads the dragged entity), the
    // sign itself only under the pointer
    ready(dragged) {
      if (refusalKeyOf(dragged.kind)) return DROP_READY.no;
      const current = sign.value;
      if (dragged.kind === DRAG_KIND.folder || dragged.kind === DRAG_KIND.place || !current) {
        return DROP_READY.none;
      }
      return current.isOk ? DROP_READY.ok : DROP_READY.no;
    },
    over(dragged) {
      // A device of the fill list only goes into a tile, a blueprint only onto a folder
      const refusal = refusalKeyOf(dragged.kind);
      if (refusal) {
        reset();
        return { text: t(refusal), isOk: false, isSingle: true };
      }
      const current = sign.value;
      if (dragged.kind === DRAG_KIND.folder || dragged.kind === DRAG_KIND.place || !current) {
        reset();
        return null;
      }
      isPointerOver.value = true;
      isDropOver.value = current.isOk;
      return { text: current.text, isOk: current.isOk, isSingle: true };
    },
    leave: reset,
    drop(dragged) {
      reset();
      if (refusalKeyOf(dragged.kind)) return;
      void drop();
    },
  };

  return { isDropOver, isPointerOver, zone };
}
