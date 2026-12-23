import { computed, ref, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import type {
  BlockSection,
  DisplayFlow,
  EditorCatalog,
  EntityOption,
  FlowChange,
} from "@/types/editor";
import { branchesOf, listsInside, type DropTarget } from "@/utils/flow/dropTargets";
import { entityFit } from "@/utils/flow/entityBlocks";

import { useEventValueMenu } from "@/composables/flow/useEventValueMenu";
import type { FlowFolds } from "@/composables/flow/useFlowFolds";
import type { OpenMenuOptions } from "@/composables/flow/useFlowPopover";

import {
  DRAG_KIND,
  DROP_READY,
  refusalKeyOf,
  type DragKind,
  type DropZone,
} from "./useDragSession";
import { addButtonOf, useEntityChoices } from "./useEntityChoices";
import { usePlainEntityDrag } from "./usePlainEntityDrag";

type FlowEntityDropOptions = {
  flow: Ref<DisplayFlow | null>;
  /** The open automation or script; dropping it into itself would loop. */
  selfId: Ref<string>;
  isEditable: Ref<boolean>;
  catalog: Ref<EditorCatalog | null>;
  /** The flow's own menu (FlowView's popover), for the choices and "Wohin genau?". */
  openMenu: (options: OpenMenuOptions) => void;
  emitChange: (change: FlowChange) => void;
  /** Folded blocks of the flow: resting on one while dragging opens it (0.17.0, Fund 16, F2). */
  folds?: Pick<FlowFolds, "dwellOver" | "endDwell">;
  /**
   * A blueprint place with steps of one kind only (`SlotLane`): an event's value cannot be
   * checked in a "Dann" there, so only its kind is offered (0.17.0, Fund 18, Leitstand B).
   */
  isLane?: boolean;
  /** The id a block has on the page, where it differs from its id in the flow (a lane's steps). */
  blockId?: (id: string) => string;
  /** What the sign says about the entry itself, where "Ein Eintrag kann nicht in sich selbst" is too general. */
  selfWhy?: () => string;
};

/**
 * Why a flow takes nothing of this kind, as a text key; null for the others. A tile of an own
 * blueprint is refused here only (0.17.0, Fund 43): its groups take it, so it has no refusal of its own.
 */
const flowRefusalOf = (kind: DragKind): string | null =>
  kind === DRAG_KIND.place ? "stateWord.tileToFlow" : refusalKeyOf(kind);

/** What the sign of a section says while an entity is dragged over the flow. */
export type DropSign = {
  text: string;
  isOk: boolean;
  /** The section itself cannot use the entity, but a list of another kind inside it can. */
  isInside?: boolean;
};

/**
 * Dropping a plain entity from the list onto a flow: the innermost list under the pointer wins
 * (a section, a branch inside it, or a list of another kind like the conditions of a Wenn block),
 * the section's sign says what happens or why it cannot, and a drop onto a section with branches
 * asks "Wohin genau?" first. Then the entity's choices ("Bewegung erkannt", "Einschalten" …), and
 * the new block goes to the end of that list (`useEntityChoices`).
 */
export function useFlowEntityDrop(options: FlowEntityDropOptions) {
  const { flow, selfId, isEditable, catalog, openMenu, emitChange, folds, isLane, blockId } =
    options;
  const { t } = useI18n();
  const drag = usePlainEntityDrag();
  const eventMenu = useEventValueMenu();
  const choices = useEntityChoices({ flow, catalog, openMenu, emitChange, isLane, blockId });
  const { targets, targetOf, fitIn, askWhere, offerChoices } = choices;

  // An event entity with values: its history is read while it is still being dragged (Fund 18)
  watch(drag.dragged, (entity) => {
    if (entity && isEditable.value) eventMenu.prepare(entity);
  });

  /** The list under the pointer while dragging; the template marks it. */
  const hoverKey = ref<string | null>(null);
  /** The section under the pointer: only it shows a sign, with the card's words (`chipSign`). */
  const chipSection = ref<BlockSection | null>(null);
  /** The words and colour of the card at the pointer: the section under the pointer shows these. */
  const chipSign = ref<DropSign | null>(null);

  function fits({ entity, target }: { entity: EntityOption; target: DropTarget }): boolean {
    if (entity.entityId === selfId.value) return false;

    return !("reason" in fitIn({ entity, target }));
  }

  /** Lists of another kind that take the dragged entity; the template marks them while it drags. */
  const openKeys = computed((): ReadonlySet<string> => {
    const entity = drag.dragged.value;
    if (!entity || !isEditable.value) return new Set();

    const open = targets.value.filter(
      (target) => target.section !== target.root && fits({ entity, target }),
    );
    return new Set(open.map((target) => target.key));
  });

  /** The sign of a section: what a drop does there, or why it cannot. Null while nothing drags. */
  function signFor(section: BlockSection): DropSign | null {
    const entity = drag.dragged.value;
    if (!entity || !isEditable.value) return null;

    if (entity.entityId === selfId.value) {
      return { text: options.selfWhy?.() ?? t("flow.drop.why.self"), isOk: false };
    }

    const fit = entityFit({ entity, section, catalog: catalog.value });
    const isInside = "reason" in fit;

    // A list inside it under the pointer
    const hovered = targetOf(hoverKey.value);
    if (hovered?.root === section && hovered.branch) {
      const { label, context } = hovered.branch;
      const what = t(`flow.drop.new.${hovered.section}`);
      const text = t("flow.drop.sign.branch", { what, branch: label, context });
      return { text, isOk: true, isInside };
    }

    // Why not, unless a list of another kind inside can use it
    if ("reason" in fit) {
      const inside = listsInside({ targets: targets.value, root: section });
      if (inside.some((target) => openKeys.value.has(target.key))) {
        return { text: t("flow.drop.sign.inside"), isOk: true, isInside: true };
      }
      return { text: t(`flow.drop.why.${fit.reason}`), isOk: false };
    }

    // A section with branches: then the user picks
    if (
      hovered?.root === section &&
      branchesOf({ targets: targets.value, root: section }).length > 0
    ) {
      return { text: t("flow.drop.sign.pick"), isOk: true };
    }

    return { text: t("flow.drop.sign.new", { what: t(`flow.drop.new.${section}`) }), isOk: true };
  }

  /** The drop list under the pointer, if an entity fits there. */
  function listAt(under: Element): { element: HTMLElement; target: DropTarget } | null {
    const element = under.closest<HTMLElement>("[data-drop-key]");
    const entity = drag.dragged.value;
    if (!element || !entity) return null;

    // Each list is its own element, also the conditions and the actions of an option (Fund 40)
    const target = targetOf(element.dataset.dropKey ?? null);
    return target && fits({ entity, target }) ? { element, target } : null;
  }

  /** The section under the pointer ("Wenn", "Dann" …), also where no list takes the entity. */
  function sectionAt(under: Element): BlockSection | null {
    const element = under.closest<HTMLElement>("[data-drop-section]");
    return (element?.dataset.dropSection as BlockSection | undefined) ?? null;
  }

  function leave(): void {
    hoverKey.value = null;
    chipSection.value = null;
    chipSign.value = null;
    folds?.endDwell();
  }

  /**
   * Plain entities and entries (helpers, scripts …) alike. Over a list that takes it the chip says
   * what happens; elsewhere in a section it says in grey why not. Over the head of a section that
   * takes it, nothing is said. The section under the pointer shows the card's words and colour.
   */
  const zone: DropZone = {
    // Its sections light up from the start (FlowView, SlotLane); the place as a whole says the same
    ready(dragged) {
      if (flowRefusalOf(dragged.kind)) return DROP_READY.no;
      const entity = drag.dragged.value;
      if (dragged.kind !== DRAG_KIND.entity && dragged.kind !== DRAG_KIND.entry) {
        return DROP_READY.none;
      }
      if (!entity || !isEditable.value) return DROP_READY.none;

      return targets.value.some((target) => fits({ entity, target }))
        ? DROP_READY.ok
        : DROP_READY.no;
    },
    over(dragged, point) {
      // A device of the fill list only goes into a tile, a blueprint only onto a folder
      const refusal = flowRefusalOf(dragged.kind);
      if (refusal) {
        leave();
        return { text: t(refusal), isOk: false, isSingle: true };
      }
      if (dragged.kind !== DRAG_KIND.entity && dragged.kind !== DRAG_KIND.entry) {
        leave();
        return null;
      }
      if (!drag.dragged.value || !isEditable.value) {
        leave();
        return null;
      }
      // A folded block under the pointer opens after a moment, so its branches take the drop
      folds?.dwellOver(point.element);
      const hit = listAt(point.element);
      hoverKey.value = hit?.target.key ?? null;
      const section = hit?.target.root ?? sectionAt(point.element);
      const sign = section ? signFor(section) : null;
      if (!section || !sign || (!hit && sign.isOk && !sign.isInside)) {
        chipSection.value = null;
        chipSign.value = null;
        return null;
      }
      chipSection.value = section;
      chipSign.value = { text: sign.text, isOk: hit !== null };
      return { text: sign.text, isOk: hit !== null, isSingle: true };
    },
    leave,
    drop(dragged, point) {
      if (dragged.kind !== DRAG_KIND.entity && dragged.kind !== DRAG_KIND.entry) {
        leave();
        return;
      }
      // Find the target before the marks go away
      const hit = listAt(point.element);
      const entity = drag.dragged.value;
      leave();
      drag.markDrop();
      if (!hit || !entity) return;

      // A section with branches: ask where exactly first
      const anchor = addButtonOf(hit.element);
      const branches = branchesOf({ targets: targets.value, root: hit.target.root });
      if (!hit.target.branch && branches.length > 0) {
        askWhere({ entity, choices: [hit.target, ...branches], anchor });
        return;
      }

      void offerChoices({ entity, target: hit.target, anchor });
    },
  };

  /**
   * A click on a row of a place's list does what dropping it at the end of the list does (0.17.0,
   * Fund 21): the same choices at the list's "+", the same new block, brought into view.
   */
  function appendTo(append: Parameters<typeof choices.appendTo>[0]): void {
    if (isEditable.value) choices.appendTo(append);
  }

  return {
    hoverKey,
    chipSection,
    chipSign,
    openKeys,
    signFor,
    zone,
    offerChoices,
    appendTo,
    targets,
  };
}
