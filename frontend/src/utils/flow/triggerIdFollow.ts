import type { ConfigPath } from "@/types/editor";
import { asList } from "@/utils/list";
import { asRecord, isRecord } from "@/utils/record";

import { getAtPath, setAtPath } from "./configPath";
import { EVENT_RECEIVED } from "./entityBlocks";
import { triggerIdOf } from "./eventChecks";
import { applyFlowChange, type ApplyFlowChangeOptions } from "./flowChanges";
import { freeTriggerId, ownTriggerId, ownTriggerIdParts } from "./ownTriggerIds";
import { flatTriggerConfigs } from "./toDisplayFlow/triggers";
import { isTemplate } from "./valueEditors";

type Config = Record<string, unknown>;

/** The keys HA takes for the triggers of an automation (the old one without "s" too). */
const TRIGGER_KEYS = new Set(["triggers", "trigger"]);

/** HA's condition "Ausgelöst durch": `condition: trigger`, `id` one ID or a list. */
const TRIGGER_CONDITION = "trigger";

/** A template that reads the ID of the trigger: `trigger.id`, `trigger['id']`, `trigger.get('id')`. */
const READS_TRIGGER_ID =
  /\btrigger\s*(?:\.\s*id\b|\[\s*["']id["']\s*\]|\.\s*get\s*\(\s*["']id["'])/;

type Rename = { triggerPath: ConfigPath; from: string; to: string };

/**
 * A change of the flow editor on an automation (0.17.0, Fund 33, owner 17.12.). When it gives an
 * event trigger another kind, an ID HomeAce gave it ("Hall dimmer · press_release", see
 * `planEventCheck`) follows the kind in the same step ("Hall dimmer · hold"), and so does every
 * "Ausgelöst durch" of the flow that asks for it. Only the draft changes, as with every change; HA
 * keeps its own format and the automation runs without HomeAce.
 *
 * It stays as it is: an ID the user chose, one that still names a kind of the trigger, a trigger of
 * several kinds afterwards, an ID another trigger shares, and every flow with a template that reads
 * the trigger's ID (templates are never rewritten). Details: docs/features/flow-editor.md.
 */
export function applyEditorChange({ config, change }: ApplyFlowChangeOptions): Config {
  const changed = applyFlowChange({ config, change });
  if (change.type !== "set") return changed;

  const rename = renameOf({ before: config, after: changed, path: change.path });
  return rename ? renamed({ config: changed, rename }) : changed;
}

function renameOf({
  before,
  after,
  path,
}: {
  before: Config;
  after: Config;
  path: ConfigPath;
}): Rename | null {
  const triggerPath = eventTriggerPath({ config: before, path });
  if (!triggerPath) return null;
  const was = getAtPath({ root: before, path: triggerPath });
  const now = getAtPath({ root: after, path: triggerPath });
  const from = triggerIdOf(was);
  // The user changed the ID itself or took it away
  if (!from || triggerIdOf(now) !== from) return null;

  const oldKinds = kindsOf(was);
  const newKinds = kindsOf(now);
  // Several kinds have no one name; none means nothing comes
  if (!oldKinds || newKinds?.length !== 1) return null;
  const [eventType = ""] = newKinds;
  const own = ownTriggerIdParts({ id: from, eventTypes: oldKinds });
  // An ID the user chose, or one that still says what comes
  if (!own || own.eventType === eventType || isTemplate(eventType)) return null;

  const triggerIds = flatTriggerConfigs(after[String(triggerPath[0])]).map(triggerIdOf);
  // Another trigger has this ID too: its checks are its own as well, so nothing moves
  if (triggerIds.filter((id) => id === from).length > 1) return null;
  if (readsTriggerId({ value: after, id: from })) return null;

  // Never onto an ID a check already asks for: a forgotten Wenn / Dann would start to run
  const taken = new Set(
    [...triggerIds, ...askedIds(after)].filter(
      (id): id is string => typeof id === "string" && id !== from,
    ),
  );
  const to = freeTriggerId({ base: ownTriggerId({ name: own.name, eventType }), taken });

  return to === from ? null : { triggerPath, from, to };
}

/** The place of the "Ereignis empfangen" trigger the change is in; null outside the triggers. */
function eventTriggerPath({
  config,
  path,
}: {
  config: Config;
  path: ConfigPath;
}): ConfigPath | null {
  const [key] = path;
  if (typeof key !== "string" || !TRIGGER_KEYS.has(key)) return null;

  // A list of triggers in the list goes one step deeper
  for (let length = 2; length <= path.length; length++) {
    const place = path.slice(0, length);
    if (kindsOf(getAtPath({ root: config, path: place }))) return place;
  }

  return null;
}

/** The kinds of an "Ereignis empfangen" trigger; null for any other block or a kind not as text. */
function kindsOf(raw: unknown): string[] | null {
  if (!isRecord(raw) || raw.trigger !== EVENT_RECEIVED) return null;
  const kinds = asList(asRecord(raw.options).event_type);

  return kinds.every((kind) => typeof kind === "string" && kind !== "")
    ? (kinds as string[])
    : null;
}

/** Every value of the config, depth first. */
function eachValue(value: unknown, visit: (value: unknown) => void): void {
  visit(value);
  if (Array.isArray(value)) value.forEach((item) => eachValue(item, visit));
  else if (isRecord(value)) Object.values(value).forEach((item) => eachValue(item, visit));
}

const isTriggerCondition = (value: unknown): value is Config =>
  isRecord(value) && value.condition === TRIGGER_CONDITION;

/** The IDs every "Ausgelöst durch" of the flow asks for. */
function askedIds(config: Config): string[] {
  const ids: string[] = [];
  eachValue(config, (value) => {
    if (!isTriggerCondition(value)) return;
    asList(value.id).forEach((id) => typeof id === "string" && ids.push(id));
  });

  return ids;
}

/** Does a template of the flow read the trigger's ID, or name this one? */
function readsTriggerId({ value, id }: { value: Config; id: string }): boolean {
  let isRead = false;
  eachValue(value, (item) => {
    if (typeof item !== "string" || !isTemplate(item)) return;
    if (READS_TRIGGER_ID.test(item) || item.includes(id)) isRead = true;
  });

  return isRead;
}

/** The trigger with its new ID, and every "Ausgelöst durch" that asked for the old one. */
function renamed({ config, rename }: { config: Config; rename: Rename }): Config {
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
