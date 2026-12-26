import type { FlowChange } from "@/types/editor";

/** What happened to the flow, for the save line ("Schritt gelöscht", "Option verschoben"). */
export const FLOW_OP = {
  added: "added",
  moved: "moved",
  duplicated: "duplicated",
  toggled: "toggled",
  removed: "removed",
  value: "value",
  /** Steps became a place for own steps, or a new one was added (0.17-Fund 15). */
  slot: "slot",
  /** A place for own steps became fixed steps again (0.17-Fund 15). */
  unslot: "unslot",
  /** The options of "Auswählen" are called options, not steps (Session 101, review F7). */
  optionAdded: "optionAdded",
  optionMoved: "optionMoved",
  optionDuplicated: "optionDuplicated",
  optionRemoved: "optionRemoved",
  /** "+ Sonst" and taking "Sonst" out (`else` of a Wenn, `default` of an Auswählen). */
  fallbackAdded: "fallbackAdded",
  fallbackRemoved: "fallbackRemoved",
} as const;
export type FlowOp = (typeof FLOW_OP)[keyof typeof FLOW_OP];

/** What a deleted part is called that comes back into a version saved without it. */
export const PUT_BACK_OP: Partial<Record<FlowOp, FlowOp>> = {
  removed: FLOW_OP.added,
  optionRemoved: FLOW_OP.optionAdded,
  fallbackRemoved: FLOW_OP.fallbackAdded,
};

/**
 * The changes of steps the save line names: those since the version saved last. `savedOps`: how many
 * of them, from the first, are in that version already (the draft went on while it was saved).
 */
export const openOps = ({ ops, savedOps = 0 }: { ops: FlowOp[]; savedOps?: number }): FlowOp[] =>
  ops.slice(savedOps);

/** The list of an "Auswählen" is its options: its path ends in `choose`. */
const isOptionList = (change: FlowChange): boolean =>
  "listPath" in change && change.listPath.at(-1) === "choose";

/** The op a change of the app's flow editor stands for in the save line. */
export function opOf(change: FlowChange): FlowOp {
  const isOption = isOptionList(change);
  switch (change.type) {
    case "insert":
      return isOption ? FLOW_OP.optionAdded : FLOW_OP.added;
    case "move":
    case "moveTo":
      return isOption ? FLOW_OP.optionMoved : FLOW_OP.moved;
    case "duplicate":
      return isOption ? FLOW_OP.optionDuplicated : FLOW_OP.duplicated;
    case "toggle":
      return FLOW_OP.toggled;
    case "remove":
      return isOption ? FLOW_OP.optionRemoved : FLOW_OP.removed;
    case "set": {
      const isFallback = ["else", "default"].includes(String(change.path.at(-1)));
      if (!isFallback) return FLOW_OP.value;
      if (change.value === undefined) return FLOW_OP.fallbackRemoved;
      return Array.isArray(change.value) && change.value.length === 0
        ? FLOW_OP.fallbackAdded
        : FLOW_OP.value;
    }
    default:
      return FLOW_OP.value;
  }
}
