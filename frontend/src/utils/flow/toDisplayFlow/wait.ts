import { WAIT_BRANCHES } from "@/core/flow/waitBranches";
import type { DisplayBlock } from "@/types/editor";

import { addableClassic, classicDefaults } from "./classicChips";
import { classicValues } from "./classicValues";
import type { StructuralBlockOptions } from "./context";

/**
 * "Warten bis": what it waits for, then what HA runs when it came ("Eingetreten") and when the time
 * ran out ("Zeit abgelaufen", both since HA 2027.1). These two only where the config has them, also
 * empty: an older HA refuses them, so HomeAce does not offer to add one.
 */
export function waitBlock({
  raw,
  id,
  context,
  make,
  branch,
}: StructuralBlockOptions): DisplayBlock {
  const block = make("wait");
  const wait = { raw, kind: "wait", id, context };
  block.chips = classicValues({
    ...wait,
    fields: ["wait_template", "timeout", "continue_on_timeout"],
  });
  block.defaults = classicDefaults({ ...wait, fields: ["continue_on_timeout"] });
  block.addable = addableClassic({ ...wait, fields: ["timeout"] });

  const until =
    "wait_for_trigger" in raw
      ? [branch({ label: "until", section: "trigger", key: "wait_for_trigger" })]
      : [];
  const after = WAIT_BRANCHES.filter((key) => key in raw);
  block.branches = [
    ...until,
    ...after.map((key) => branch({ label: key, section: "action", key })),
  ];
  return block;
}
