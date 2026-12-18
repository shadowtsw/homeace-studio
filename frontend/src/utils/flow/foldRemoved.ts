import type { FlowChange } from "@/types/editor";

import { remapFolded } from "./foldState";

/**
 * `remapFolded`, and a key taken out ("Sonst" removed: `set` to nothing) lets go of the folded
 * blocks under it too. Else a block added there later would stand folded without anyone folding it.
 *
 * @example
 * remapFoldedAfter({
 *   ids: new Set(["actions.0.else.0", "actions.1"]),
 *   change: { type: "set", path: ["actions", 0, "else"], value: undefined },
 * })
 * // → Set { "actions.1" }
 */
export function remapFoldedAfter({
  ids,
  change,
}: {
  ids: ReadonlySet<string>;
  change: FlowChange;
}): Set<string> {
  if (change.type !== "set" || change.value !== undefined) return remapFolded({ ids, change });
  const own = change.path.join(".");

  return new Set([...ids].filter((id) => id !== own && !id.startsWith(`${own}.`)));
}
