import type { ComputedRef, InjectionKey, Ref } from "vue";

import type { DropSign } from "@/composables/dragDrop/useFlowEntityDrop";
import type { EventCheckLines } from "@/composables/flow/useEventCheckLines";
import type { FlowBranches } from "@/composables/flow/useFlowBranches";
import type { FlowFolds } from "@/composables/flow/useFlowFolds";
import type { AddTarget, ChipEdit, ChoiceOption, DisplayBlock } from "@/types/editor";
import type { BlockRunState } from "@/utils/runs/runStates";

/**
 * What FlowView hands down to every (nested) FlowBlock, so chips and menus can open their popover
 * without passing events up through each level of nesting.
 */
export type FlowEditing = {
  /** False for read-only flows: chips are plain text, menus and add buttons are hidden. */
  isEditable: Ref<boolean>;
  /** Opens the value editor next to the clicked chip. */
  openEditor: (options: { edit: ChipEdit; anchor: HTMLElement }) => void;
  /** Opens the list of optional fields that can be added to a block. */
  openAddMenu: (options: { fields: ChipEdit[]; anchor: HTMLElement }) => void;
  /** Opens the ⋮ menu of a block: move, duplicate, disable, delete. */
  openBlockMenu: (options: { block: DisplayBlock; anchor: HTMLElement }) => void;
  /**
   * Copy and trash at the block's row (0.17.1), with the words and locks of its ⋮. `hasNote`: with
   * the line of what goes along.
   */
  blockButtons: {
    optionsOf: (block: DisplayBlock, options: { hasNote: boolean }) => ChoiceOption[];
    pick: (options: { block: DisplayBlock; value: string }) => void;
  };
  /** Opens the list of block types to add to a list. */
  openTypePicker: (options: { target: AddTarget; anchor: HTMLElement }) => void;
  /** The list a dragged entity or block would land in (`data-drop-key`); null while nothing drags. */
  dropHoverKey: Readonly<Ref<string | null>>;
  /** Lists of another kind than their section that take what is dragged (a Wenn's conditions). */
  dropOpenKeys: Readonly<Ref<ReadonlySet<string>>>;
  /** Call on a block head's pointerdown: after 10 px the block is dragged (0.17.0, Fund 14). */
  pressBlock?: (options: { event: PointerEvent; block: DisplayBlock; name?: string }) => void;
  /** The block being dragged out of this flow: it stays pale at its place. */
  liftedId?: Readonly<Ref<string | null>>;
  /** The block whose description is being typed in its head (0.17.0, Fund 17); null for none. */
  describingId: Ref<string | null>;
  /** Takes the typed description: empty removes it. Only the draft changes, not HA. */
  describe: (options: { block: DisplayBlock; text: string }) => void;
  /** Leaves the description field without a change. */
  stopDescribing: () => void;
  /** "+ Option N" / "+ Sonst" of "Auswählen" and "Wenn / Dann" (0.17.0, Fund 39). */
  addBranch: FlowBranches["addBranch"];
  /** The ⋮ at the head of an option or "Sonst": move, copy, remove (0.17.0, Fund 39). */
  openBranchMenu: FlowBranches["openBranchMenu"];
};

export const FLOW_EDITING: InjectionKey<FlowEditing> = Symbol("flowEditing");

/** Whether a block above this one is disabled: HA skips everything under it (counter-review G3). */
export const FLOW_IN_DISABLED: InjectionKey<Readonly<Ref<boolean>>> = Symbol("flowInDisabled");

/** What every block did in the run shown on the flow; null for the plain flow. */
export const FLOW_RUN_STATES: InjectionKey<ComputedRef<ReadonlyMap<string, BlockRunState> | null>> =
  Symbol("flowRunStates");

/**
 * Folding blocks with branches (0.17.0, Fund 16). Read-only flows fold too, so it is provided
 * apart from the editing.
 */
export const FLOW_FOLDS: InjectionKey<FlowFolds> = Symbol("flowFolds");

/**
 * The names of the entities the flow's triggers watch (0.17.0, Fund 23): a folded block's condition
 * leaves them out, since the triggers say them already.
 */
export const FLOW_TRIGGER_THINGS: InjectionKey<ComputedRef<ReadonlySet<string>>> =
  Symbol("flowTriggerThings");

/**
 * The line under an event trigger of an entity that sends values (0.17.0, Fund 18), by block id:
 * what "Dann" checks, or that it comes for every value, with a link to check one more (Fund 29);
 * and the kinds of event a value of a condition is checked for (its window offers their values).
 */
export const FLOW_EVENT_LINES: InjectionKey<EventCheckLines> = Symbol("flowEventLines");

/**
 * The formulas of an automation whose trigger IDs follow kind and device (0.17.0, Fund 33): when
 * one reads an ID, it stays, and the line under the trigger says why. Only the automation editor
 * renames, so only it provides them.
 */
export const FLOW_TEMPLATES: InjectionKey<ComputedRef<string[]>> = Symbol("flowTemplates");

/**
 * HA's page of the open automation or script (0.17.0, G7): a block with a field only HA can set
 * leads there. Not provided where HA has no editor for the flow (an own blueprint).
 */
export const FLOW_HA_PAGE: InjectionKey<ComputedRef<string | null>> = Symbol("flowHaPage");

/** Fitting sections light up, the others step back, unless a list inside takes the entity. */
export function dropClass(sign: DropSign | null | undefined): string {
  if (!sign) return "";
  if (sign.isInside) return "flow-view__section--drop-inside";

  return sign.isOk ? "flow-view__section--drop-ok" : "flow-view__section--drop-no";
}
