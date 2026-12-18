import type { ConfigPath, FlowChange } from "@/types/editor";

/** Block menu actions, as the values of its choice list. */
export const BLOCK_ACTION = {
  up: "up",
  down: "down",
  moveTo: "moveTo",
  describe: "describe",
  duplicate: "duplicate",
  toggle: "toggle",
  remove: "remove",
} as const;

/** The change a block menu action stands for; null for an unknown action. */
export function blockChange({
  action,
  listPath,
  index,
}: {
  action: string;
  listPath: ConfigPath;
  index: number;
}): FlowChange | null {
  switch (action) {
    case BLOCK_ACTION.up:
      return { type: "move", listPath, from: index, to: index - 1 };
    case BLOCK_ACTION.down:
      return { type: "move", listPath, from: index, to: index + 1 };
    case BLOCK_ACTION.duplicate:
      return { type: "duplicate", listPath, index };
    case BLOCK_ACTION.toggle:
      return { type: "toggle", listPath, index };
    case BLOCK_ACTION.remove:
      return { type: "remove", listPath, index };
    default:
      return null;
  }
}
