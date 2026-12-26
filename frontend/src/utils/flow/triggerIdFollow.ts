import type { ConfigPath } from "@/types/editor";
import { asList } from "@/utils/list";
import { asRecord, isRecord } from "@/utils/record";

import { followDeviceChecks, type DeviceSwap } from "./checksFollowDevice";
import { getAtPath } from "./configPath";
import { EVENT_RECEIVED } from "./entityBlocks";
import { eventTriggerOf, triggerIdOf } from "./eventChecks";
import { applyFlowChange, type ApplyFlowChangeOptions } from "./flowChanges";
import { ownTriggerId, ownTriggerIdParts } from "./ownTriggerIds";
import { flatTriggerConfigs } from "./toDisplayFlow/triggers";
import { renamed, renameTo, triggerPathOf, type Rename } from "./triggerIdRenameSteps";
import { valueRenameOf } from "./triggerIdValueFollow";
import { isTemplate } from "./valueEditors";

type Config = Record<string, unknown>;

/** What HomeAce knows of HA's event entities (`EntryFlowTab`). */
export type EventDevices = {
  /** The name an entity gives a trigger ID (`idNameOf`); null when HA does not know it. */
  nameOf: (entityId: string) => string | null;
  /**
   * The value names it is known to send ("button"): its last event's, its history's when read;
   * empty when its events bring none, null before its first event (`knownKeysOf`).
   */
  keysOf: (entityId: string) => readonly string[] | null;
};
type TriggerIdNameOf = EventDevices["nameOf"];

type OwnParts = { name: string; eventType: string };

/**
 * A change of the flow editor on an automation (0.17.0, Fund 33, owner 17.12.). When it gives an
 * event trigger another kind or another device, an ID HomeAce gave it ("Hall dimmer ·
 * press_release", see `planEventCheck`) follows in the same step ("Hall dimmer · hold", "Bath
 * dimmer · press_release"), and so does every "Ausgelöst durch" of the flow that asks for it. Only
 * the draft changes, as with every change; HA keeps its own format and it runs without HomeAce.
 *
 * It stays as it is: an ID the user chose, a name part that is not the old device's name, an ID
 * that still fits, a trigger of several kinds afterwards, an ID another trigger shares, and every
 * flow with a formula that reads the trigger's ID (formulas are never rewritten; the line under the
 * trigger says so). With another device its value checks follow too (`followDeviceChecks`).
 * Any other trigger: an ID HomeAce gave it ("Hall motion · on") follows its value ("Hall motion ·
 * off"); the name part stays, also with another entity (0.17.3, owner: "ja, nur der Wert").
 * Without `devices` the device part and the checks stay. Details: docs/features/flow-editor.md.
 */
export function applyEditorChange({
  config,
  change,
  devices,
}: ApplyFlowChangeOptions & { devices?: EventDevices }): Config {
  const changed = applyFlowChange({ config, change });
  if (change.type !== "set") return changed;

  const nameOf = devices?.nameOf;
  const rename =
    renameOf({ before: config, after: changed, path: change.path, nameOf }) ??
    valueRenameOf({ before: config, after: changed, path: change.path });
  const named = rename ? renamed({ config: changed, rename }) : changed;
  const swap =
    devices && deviceSwapOf({ before: config, after: named, path: change.path, devices });

  return swap ? followDeviceChecks({ config: named, swap }) : named;
}

/**
 * Another event entity at the trigger, with the ID its checks ask for (review K3); null for none,
 * a trigger without an ID, or an ID another trigger shares (its checks are that one's too).
 */
function deviceSwapOf({
  before,
  after,
  path,
  devices,
}: {
  before: Config;
  after: Config;
  path: ConfigPath;
  devices: EventDevices;
}): DeviceSwap | null {
  const triggerPath = eventTriggerPath({ config: before, path });
  if (!triggerPath) return null;
  const now = getAtPath({ root: after, path: triggerPath });
  const from = eventTriggerOf(getAtPath({ root: before, path: triggerPath }))?.entityId;
  const to = eventTriggerOf(now)?.entityId;
  const id = triggerIdOf(now);
  if (!from || !to || from === to || !id) return null;

  const triggerIds = flatTriggerConfigs(after[String(triggerPath[0])]).map(triggerIdOf);
  if (triggerIds.filter((item) => item === id).length > 1) return null;

  return { id, from, to, keys: devices.keysOf(to) };
}

function renameOf({
  before,
  after,
  path,
  nameOf,
}: {
  before: Config;
  after: Config;
  path: ConfigPath;
  nameOf?: TriggerIdNameOf;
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
  const own = oldKinds && ownTriggerIdParts({ id: from, eventTypes: oldKinds });
  // An ID the user chose
  if (!own || !newKinds) return null;
  const eventType = kindAfter({ own, kinds: newKinds });
  const name = nameAfter({ own, was, now, nameOf });
  if (!eventType || (eventType === own.eventType && name === own.name)) return null;

  return renameTo({ after, triggerPath, from, base: ownTriggerId({ name, eventType }) });
}

/** The kind the ID names afterwards: the same while the trigger has it, else its one new kind. */
function kindAfter({ own, kinds }: { own: OwnParts; kinds: string[] }): string | null {
  if (kinds.includes(own.eventType)) return own.eventType;
  const [only = ""] = kinds;

  // Several kinds have no one name; none means nothing comes
  return kinds.length === 1 && !isTemplate(only) ? only : null;
}

/**
 * The name the ID gives afterwards: the new device's when the trigger has another one and the name
 * was exactly the old device's (owner 17.12.: "ja mitnehmen"); else as it stands.
 */
function nameAfter({
  own,
  was,
  now,
  nameOf,
}: {
  own: OwnParts;
  was: unknown;
  now: unknown;
  nameOf?: TriggerIdNameOf;
}): string {
  const oldEntity = eventTriggerOf(was)?.entityId;
  const newEntity = eventTriggerOf(now)?.entityId;
  if (!nameOf || !oldEntity || !newEntity || oldEntity === newEntity) return own.name;
  if (nameOf(oldEntity) !== own.name) return own.name;
  const name = nameOf(newEntity);

  // A device HA does not know, or one without a name, gives none
  return name ? name : own.name;
}

/** The place of the "Ereignis empfangen" trigger the change is in; null outside the triggers. */
const eventTriggerPath = ({ config, path }: { config: Config; path: ConfigPath }) =>
  triggerPathOf({ config, path, isTrigger: (raw) => kindsOf(raw) !== null });

/** The kinds of an "Ereignis empfangen" trigger; null for any other block or a kind not as text. */
function kindsOf(raw: unknown): string[] | null {
  if (!isRecord(raw) || raw.trigger !== EVENT_RECEIVED) return null;
  const kinds = asList(asRecord(raw.options).event_type);

  return kinds.every((kind) => typeof kind === "string" && kind !== "")
    ? (kinds as string[])
    : null;
}
