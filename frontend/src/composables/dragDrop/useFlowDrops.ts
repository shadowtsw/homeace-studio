import { computed } from "vue";

import type { BlockSection } from "@/types/editor";

import type { FlowBlockDrop } from "./useFlowBlockDrop";
import type { DropSign } from "./useFlowEntityDrop";
import { DRAG_KIND, type Drag, type DropZone } from "./useDragSession";

type EntityDropParts = {
  zone: DropZone;
  signFor: (section: BlockSection) => DropSign | null;
  hoverKey: { value: string | null };
  chipSection: { value: BlockSection | null };
  chipSign: { value: DropSign | null };
  openKeys: { value: ReadonlySet<string> };
};

/**
 * One drop place for a flow (FlowView, a blueprint's place for own steps): entities from the list,
 * and the flow's own blocks (0.17.0, Fund 14). A block of another flow goes to the entity part,
 * which refuses it by name ("Ein Baustein bleibt in seinem Ablauf").
 */
export function useFlowDrops({
  entityDrop,
  blockDrop,
}: {
  entityDrop: EntityDropParts;
  blockDrop: FlowBlockDrop;
}) {
  const isOwnBlock = (drag: Drag): boolean =>
    drag.kind === DRAG_KIND.block && blockDrop.liftedId.value !== null;
  const isMoving = computed(() => blockDrop.liftedId.value !== null);

  const zone: DropZone = {
    ready: (drag) => (isOwnBlock(drag) ? blockDrop.zone : entityDrop.zone).ready(drag),
    over: (drag, point) => (isOwnBlock(drag) ? blockDrop.zone : entityDrop.zone).over(drag, point),
    leave: () => {
      blockDrop.zone.leave?.();
      entityDrop.zone.leave?.();
    },
    drop: (drag, point) => (isOwnBlock(drag) ? blockDrop.zone : entityDrop.zone).drop(drag, point),
  };

  return {
    zone,
    /** What a section says while something is dragged over the flow; null otherwise. */
    signFor: (section: BlockSection): DropSign | null =>
      isMoving.value ? blockDrop.signFor(section) : entityDrop.signFor(section),
    hoverKey: computed(() =>
      isMoving.value ? blockDrop.hoverKey.value : entityDrop.hoverKey.value,
    ),
    chipSection: computed(() =>
      isMoving.value ? blockDrop.chipSection.value : entityDrop.chipSection.value,
    ),
    chipSign: computed(() =>
      isMoving.value ? blockDrop.chipSign.value : entityDrop.chipSign.value,
    ),
    openKeys: computed(() =>
      isMoving.value ? blockDrop.openKeys.value : entityDrop.openKeys.value,
    ),
  };
}
