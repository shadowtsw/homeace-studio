import type { Ref } from "vue";

import { useFlowBlockDrop } from "@/composables/dragDrop/useFlowBlockDrop";
import { useFlowDrops } from "@/composables/dragDrop/useFlowDrops";
import { useFlowEntityDrop } from "@/composables/dragDrop/useFlowEntityDrop";
import type { DisplayFlow, EditorCatalog, FlowChange, FlowKind } from "@/types/editor";

import { useFlowBranches } from "./useFlowBranches";
import type { FlowFolds } from "./useFlowFolds";
import type { OpenMenuOptions } from "./useFlowPopover";
import { useFlowSections } from "./useFlowSections";

type Options = {
  flow: Ref<DisplayFlow | null>;
  kind: Ref<FlowKind>;
  /** The open automation or script; dropping it into itself would loop. */
  selfId: Ref<string>;
  isEditable: Ref<boolean>;
  catalog: Ref<EditorCatalog | null>;
  folds: FlowFolds;
  /** What else goes with a removed part (an own blueprint: its ingredients); null for nothing. */
  removeNote: Ref<((part: { id: string }) => string | null) | undefined>;
  /** The flow's own menu (FlowView's popover). */
  openMenu: (options: OpenMenuOptions) => void;
  /** Closes the menu the choice came from, then sends the change. */
  emitChange: (change: FlowChange | null) => void;
};

/**
 * Everything the flow does with dragging and its sections: plain entities dropped from the list,
 * the flow's own blocks dragged or moved by "Verschieben nach …" (0.17.0, Fund 14), options and
 * "Sonst" of "Auswählen" and "Wenn / Dann" (Fund 39), and the sections with the sign each shows.
 */
export function useFlowDragging(options: Options) {
  const { flow, kind, selfId, isEditable, catalog, folds, removeNote, openMenu, emitChange } =
    options;

  const entityDrop = useFlowEntityDrop({
    flow,
    selfId,
    isEditable,
    catalog,
    openMenu,
    emitChange,
    folds,
  });
  const blockDrop = useFlowBlockDrop({
    flow,
    isEditable,
    emitChange,
    openMenu,
    folds,
    sectionTitle: (section) =>
      sections.value.find((item) => item.add.section === section)?.title ?? section,
  });
  const drops = useFlowDrops({ entityDrop, blockDrop });
  const branches = useFlowBranches({ openMenu, emitChange, removeNote });
  const { sections, dropSigns } = useFlowSections({ flow, kind, signFor: drops.signFor });

  return { drops, blockDrop, branches, sections, dropSigns };
}
