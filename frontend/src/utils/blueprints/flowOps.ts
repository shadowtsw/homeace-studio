import type { FlowChange } from "@/types/editor";

/** What happened to the flow, for the save line ("Schritt gelöscht", "Schritt verschoben"). */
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
} as const;
export type FlowOp = (typeof FLOW_OP)[keyof typeof FLOW_OP];

/** The op a change of the app's flow editor stands for in the save line. */
export function opOf(change: FlowChange): FlowOp {
  switch (change.type) {
    case "insert":
      return FLOW_OP.added;
    case "move":
    case "moveTo":
      return FLOW_OP.moved;
    case "duplicate":
      return FLOW_OP.duplicated;
    case "toggle":
      return FLOW_OP.toggled;
    case "remove":
      return FLOW_OP.removed;
    default:
      return FLOW_OP.value;
  }
}
