import type { ConfigPath } from "@/types/editor";
import { plainCopy } from "@/utils/plainCopy";
import { isRecord } from "@/utils/record";

/** The keys HA takes for the triggers of an automation (the old one without "s" too). */
export const TRIGGER_KEYS: ReadonlySet<unknown> = new Set(["triggers", "trigger"]);
/** The one key of HA's list of triggers. */
const TRIGGER_LIST_KEY = "triggers";

/**
 * What "Duplizieren" puts below a block. The copy of a trigger has no ID (Session 108, finding 3,
 * owner 18.12.): with the original's ID it would pass every "Ausgelöst durch" of the original
 * without a word; picked there later, it gets its own. So do the triggers of a copied list of
 * triggers. Those of "Warten bis" keep theirs: no condition asks for them and the flow shows none.
 */
export function blockCopy({ block, listPath }: { block: unknown; listPath: ConfigPath }): unknown {
  const copy = plainCopy(block);
  return TRIGGER_KEYS.has(listPath[0]) ? withoutId(copy) : copy;
}

function withoutId(trigger: unknown): unknown {
  if (!isRecord(trigger)) return trigger;
  const rest = { ...trigger };
  delete rest.id;
  const inner = rest[TRIGGER_LIST_KEY];
  if (inner === undefined) return rest;

  return {
    ...rest,
    [TRIGGER_LIST_KEY]: Array.isArray(inner) ? inner.map(withoutId) : withoutId(inner),
  };
}
