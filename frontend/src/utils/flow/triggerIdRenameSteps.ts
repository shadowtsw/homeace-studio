import type { ConfigPath } from "@/types/editor";
import { asList } from "@/utils/list";
import { isRecord } from "@/utils/record";

import { getAtPath, setAtPath } from "./configPath";
import { triggerIdOf } from "./eventChecks";
import { freeTriggerId, readsTriggerId, templatesOf } from "./ownTriggerIds";
import { flatTriggerConfigs } from "./toDisplayFlow/triggers";
import { TRIGGER_KEYS } from "./triggerCopy";

/**
 * What every follow of a trigger ID shares (kind and device: `triggerIdFollow.ts`, value:
 * `triggerIdValueFollow.ts`): where the trigger is, the locks and the new ID, and the rename itself.
 */

type Config = Record<string, unknown>;

/** HA's condition "Ausgelöst durch": `condition: trigger`, `id` one ID or a list. */
const TRIGGER_CONDITION = "trigger";

export type Rename = { triggerPath: ConfigPath; from: string; to: string };

/**
 * The shortest place on the change's path where `isTrigger` finds a trigger; null outside the
 * triggers. A list of triggers in the list goes one step deeper.
 */
export function triggerPathOf({
  config,
  path,
  isTrigger,
}: {
  config: Config;
  path: ConfigPath;
  isTrigger: (raw: unknown) => boolean;
}): ConfigPath | null {
  const [key] = path;
  if (typeof key !== "string" || !TRIGGER_KEYS.has(key)) return null;

  for (let length = 2; length <= path.length; length++) {
    const place = path.slice(0, length);
    if (isTrigger(getAtPath({ root: config, path: place }))) return place;
  }

  return null;
}

/**
 * The rename of a trigger's ID onto `base`, free among the flow's IDs; null where it stays: another
 * trigger shares the ID, a formula may read it, or it would not change. Kind, device and value
 * (`valueRenameOf`) follow by the same rules.
 */
export function renameTo({
  after,
  triggerPath,
  from,
  base,
}: {
  after: Config;
  triggerPath: ConfigPath;
  from: string;
  base: string;
}): Rename | null {
  const triggerIds = flatTriggerConfigs(after[String(triggerPath[0])]).map(triggerIdOf);
  // Another trigger has this ID too: its checks are its own as well, so nothing moves
  if (triggerIds.filter((id) => id === from).length > 1) return null;
  if (readsTriggerId({ templates: templatesOf(after), id: from })) return null;

  // Never onto an ID a check already asks for: a forgotten Wenn / Dann would start to run
  const taken = new Set(
    [...triggerIds, ...askedIds(after)].filter(
      (id): id is string => typeof id === "string" && id !== from,
    ),
  );
  const to = freeTriggerId({ base, taken });

  return to === from ? null : { triggerPath, from, to };
}

const isTriggerCondition = (value: unknown): value is Config =>
  isRecord(value) && value.condition === TRIGGER_CONDITION;

/** The IDs every "Ausgelöst durch" of the flow asks for, at any depth. */
export function askedIds(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(askedIds);
  if (!isRecord(value)) return [];
  const own = isTriggerCondition(value) ? asList(value.id) : [];

  return [...own, ...Object.values(value).flatMap(askedIds)];
}

/** The trigger with its new ID, and every "Ausgelöst durch" that asked for the old one. */
export function renamed({ config, rename }: { config: Config; rename: Rename }): Config {
  const { triggerPath, from, to } = rename;
  const withId = setAtPath({ root: config, path: [...triggerPath, "id"], value: to });
  const follow = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(follow);
    if (!isRecord(value)) return value;
    const copy = Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, follow(item)]),
    );
    if (!isTriggerCondition(copy)) return copy;
    // One ID or a list of them, as it was
    const ids = copy.id;
    if (ids === from) copy.id = to;
    else if (Array.isArray(ids)) copy.id = ids.map((item) => (item === from ? to : item));
    return copy;
  };

  return follow(withId) as Config;
}
