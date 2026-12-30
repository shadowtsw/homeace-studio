// Copied from core/blueprints/import/haveALook.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { INPUT_TAG } from "./blueprintFormat";
import { FLOW_ACTION_SOURCE, type FlowActions, type FlowActionsSource } from "./flowActions";
import { isInputRef, isRecord, own, walk, type Raw } from "./tree";

/**
 * The lines of "Schau drauf" ("Have a look") in the preview of a blueprint from outside (scene A5,
 * findings A5-1 and A5-2 of 08.12.2026): what reaches beyond devices, where a formula decides what
 * is called, and what a user wants to know before letting a stranger's flow run: a trigger anyone
 * who knows its ID can fire, locks, the alarm, doors, and "all" as a target. Lines only, no
 * verdict: HA runs all of it, like HA's own import.
 */

export const LOOK_KIND = {
  /** A written action that reaches beyond devices (`FlowAction.isPowerful`). */
  powerful: "powerful",
  /** A formula decides which action is called. */
  formula: "formula",
  /** A webhook trigger with an ID the blueprint brings: whoever knows it can start the flow. */
  webhook: "webhook",
  /** `lock.unlock` or `lock.open`. */
  unlocks: "unlocks",
  /** `alarm_control_panel.alarm_disarm`. */
  disarms: "disarms",
  /** A cover opened, toggled or moved to a position: garage doors, gates, shutters. */
  opens: "opens",
  /** `entity_id: all`: every entity of the action's domain. */
  allDevices: "allDevices",
} as const;
export type LookKind = (typeof LOOK_KIND)[keyof typeof LOOK_KIND];

export type Look =
  | { kind: typeof LOOK_KIND.powerful; action: string }
  | {
      kind: typeof LOOK_KIND.webhook;
      /** `local_only: false`: also from the internet (e.g. through Nabu Casa), not only at home. */
      isFromInternet: boolean;
    }
  | {
      kind:
        | typeof LOOK_KIND.formula
        | typeof LOOK_KIND.unlocks
        | typeof LOOK_KIND.disarms
        | typeof LOOK_KIND.opens
        | typeof LOOK_KIND.allDevices;
    };

/** Actions on devices that keep a home safe, and the line each gets. */
const SAFETY_ACTIONS: ReadonlyMap<string, LookKind> = new Map([
  ["lock.unlock", LOOK_KIND.unlocks],
  ["lock.open", LOOK_KIND.unlocks],
  ["alarm_control_panel.alarm_disarm", LOOK_KIND.disarms],
  ["cover.open_cover", LOOK_KIND.opens],
  ["cover.toggle", LOOK_KIND.opens],
  ["cover.set_cover_position", LOOK_KIND.opens],
]);
/** The same as device actions, by `domain.type`. */
const SAFETY_DEVICE_ACTIONS: ReadonlyMap<string, LookKind> = new Map([
  ["lock.unlock", LOOK_KIND.unlocks],
  ["lock.open", LOOK_KIND.unlocks],
  ["alarm_control_panel.disarm", LOOK_KIND.disarms],
  ["cover.open", LOOK_KIND.opens],
  ["cover.set_position", LOOK_KIND.opens],
]);
/** A device trigger or condition has one of these; a device action none. */
const NO_ACTION_KEYS = ["trigger", "platform", "condition"] as const;

/** The trigger keys that name the kind; `platform` is HA's older spelling. */
const TRIGGER_KEYS = ["trigger", "platform"] as const;
/** HA's word for every entity of a domain (`ENTITY_MATCH_ALL`). */
const ALL = "all";

/**
 * The lines of "Schau drauf", in a fixed order: the webhook, safety actions, "all", then powerful
 * actions in the order of `actions` and one line for formulas. Each line once.
 *
 * @example haveALook({ flow: { triggers: [{ trigger: "webhook", webhook_id: "x" }] }, ingredients: [] },
 *   { actions: [], hiddenCount: 0 })
 * // [{ kind: "webhook", isFromInternet: false }]
 */
export function haveALook(source: FlowActionsSource, actions: FlowActions): Look[] {
  const looks: Look[] = [];
  const webhook = webhookOf(source);
  if (webhook) looks.push(webhook);

  const fixed = new Set(
    actions.actions
      .filter((item) => item.source === FLOW_ACTION_SOURCE.fixed)
      .map((item) => item.action),
  );
  const called = new Set([...fixed].map((action) => SAFETY_ACTIONS.get(action)));
  const onDevices = deviceActionKinds(source);
  for (const kind of [LOOK_KIND.unlocks, LOOK_KIND.disarms, LOOK_KIND.opens] as const) {
    if (called.has(kind) || onDevices.has(kind)) looks.push({ kind });
  }
  if (targetsAll(source)) looks.push({ kind: LOOK_KIND.allDevices });

  for (const item of actions.actions) {
    if (item.source === FLOW_ACTION_SOURCE.template) looks.push({ kind: LOOK_KIND.formula });
    else if (item.source === FLOW_ACTION_SOURCE.fixed && item.isPowerful)
      looks.push({ kind: LOOK_KIND.powerful, action: item.action });
  }
  return unique(looks);
}

/**
 * The lines `current` has and `before` has not, for "Ersetzen" (A5-2): what the new version brings.
 * A webhook that now also listens to the internet counts as new.
 */
export function newLooks(current: readonly Look[], before: readonly Look[]): Look[] {
  const known = new Set(before.map(lookKey));
  return current.filter((look) => !known.has(lookKey(look)));
}

/** One text per line, to compare two lists. */
export function lookKey(look: Look): string {
  if (look.kind === LOOK_KIND.powerful) return `${look.kind}:${look.action}`;
  if (look.kind === LOOK_KIND.webhook) return `${look.kind}:${look.isFromInternet}`;
  return look.kind;
}

function unique(looks: Look[]): Look[] {
  const seen = new Set<string>();
  return looks.filter((look) => {
    const key = lookKey(look);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * A webhook trigger whose ID the blueprint brings (written, or the default of an input): its author
 * knows it. One from the internet wins over one only from home.
 */
function webhookOf({ flow, ingredients }: FlowActionsSource): Look | null {
  const defaults = new Map(ingredients.map((item) => [item.key, item.default]));
  /** The value as the blueprint brings it: an input's default stands for the input. */
  const brought = (value: unknown): unknown =>
    isInputRef(value) ? defaults.get(value[INPUT_TAG]) : value;

  let found: Look | null = null;
  const visit = (value: unknown): boolean | void => {
    if (!isRecord(value) || !isWebhookTrigger(value)) return;
    const id = brought(own(value, "webhook_id"));
    if (typeof id !== "string" || id.trim() === "") return;
    // HA's default is `local_only: true`
    const isFromInternet = brought(own(value, "local_only")) === false;
    if (!found || isFromInternet) found = { kind: LOOK_KIND.webhook, isFromInternet };
  };
  walk(flow, visit);
  for (const item of ingredients) walk(item.default, visit);
  return found;
}

function isWebhookTrigger(value: Raw): boolean {
  return TRIGGER_KEYS.some((key) => own(value, key) === "webhook");
}

/** The safety lines of the device actions, in the flow or in a default. */
function deviceActionKinds({ flow, ingredients }: FlowActionsSource): Set<LookKind> {
  const found = new Set<LookKind>();
  const visit = (value: unknown): void => {
    if (!isRecord(value) || own(value, "device_id") === undefined) return;
    if (NO_ACTION_KEYS.some((key) => own(value, key) !== undefined)) return;
    const domain = own(value, "domain");
    const type = own(value, "type");
    if (typeof domain !== "string" || typeof type !== "string") return;
    const kind = SAFETY_DEVICE_ACTIONS.get(`${domain}.${type}`);
    if (kind) found.add(kind);
  };
  walk(flow, visit);
  for (const item of ingredients) walk(item.default, visit);
  return found;
}

/** `entity_id: all` anywhere in the flow or in a default (HA lowercases it). */
function targetsAll({ flow, ingredients }: FlowActionsSource): boolean {
  let isFound = false;
  const visit = (value: unknown): boolean | void => {
    if (isFound) return false;
    if (!isRecord(value)) return;
    const target = own(value, "entity_id");
    if (typeof target === "string" && target.trim().toLowerCase() === ALL) isFound = true;
  };
  walk(flow, visit);
  for (const item of ingredients) walk(item.default, visit);
  return isFound;
}
