import type { ConfigPath } from "@/types/editor";
import { isRecord } from "@/utils/record";

import { getAtPath } from "./configPath";
import { EVENT_RECEIVED } from "./entityBlocks";
import { triggerIdOf } from "./eventChecks";
import { ownTriggerId, ownTriggerIdParts } from "./ownTriggerIds";
import { valuePart } from "./triggerIdChoices";
import { renameTo, triggerPathOf, type Rename } from "./triggerIdFollow";

type Config = Record<string, unknown>;

/** The kind of a trigger as HA writes it, the old syntax too; null for anything else. */
function kindOf(raw: unknown): string | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.trigger === "string") return raw.trigger;

  return typeof raw.platform === "string" ? raw.platform : null;
}

const isTrigger = (raw: unknown): boolean => kindOf(raw) !== null;

/**
 * The ID follows the value (0.17.3, Session 108 finding 12; owner: "ja, nur der Wert"). HomeAce
 * gave a trigger the ID "<name> · <value>" ("Hall motion · on", `triggerIdPicks`); the user then
 * changes what it waits for ("zu Aus"): the ID becomes "Hall motion · off" in the same step, and
 * `renamed` takes every "Ausgelöst durch" along. Only the value part changes: the name stays as it
 * stands, also when the trigger has another entity by now. "Ereignis empfangen" follows kind and
 * device by `renameOf` instead.
 *
 * Null where it stays: the user changed the ID in this step, no ID, a kind that changed, a value
 * that is a formula, an `!input`, several values or none (`valuePart`), an ID that does not end in
 * " · <old value>" (the user's own), and the locks of `renameTo` (shared ID, a formula may read it,
 * never onto an ID a check asks for). Only the config counts, never a state of the home.
 */
export function valueRenameOf({
  before,
  after,
  path,
}: {
  before: Config;
  after: Config;
  path: ConfigPath;
}): Rename | null {
  const triggerPath = triggerPathOf({ config: before, path, isTrigger });
  if (!triggerPath) return null;
  const was = getAtPath({ root: before, path: triggerPath });
  const now = getAtPath({ root: after, path: triggerPath });
  const from = triggerIdOf(was);
  // The user changed the ID itself or took it away
  if (!from || triggerIdOf(now) !== from) return null;

  const kind = kindOf(was);
  if (!kind || kind === EVENT_RECEIVED || kindOf(now) !== kind) return null;
  if (!isRecord(was) || !isRecord(now)) return null;
  const oldValue = valuePart(was, kind);
  const newValue = valuePart(now, kind);
  if (oldValue === null || newValue === null || oldValue === newValue) return null;

  const own = ownTriggerIdParts({ id: from, eventTypes: [oldValue] });
  // An ID the user chose
  if (!own) return null;

  return renameTo({
    after,
    triggerPath,
    from,
    base: ownTriggerId({ name: own.name, eventType: newValue }),
  });
}
