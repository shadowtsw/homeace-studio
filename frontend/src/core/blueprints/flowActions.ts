// Copied from core/blueprints/flowActions.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { INPUT_TAG } from "./blueprintFormat";
import { isInputRef, isRecord, isTemplate, join, own, plainText, type Raw } from "./tree";

/**
 * Which actions a blueprint's flow calls, for "Have a look" before it is imported or used (scene
 * A5): one entry per action, with the places in the flow. HA runs any action a blueprint names, like
 * HA's own import; the list lets the user see the strong ones before deciding.
 */

/** How the step names its action. */
export const FLOW_ACTION_SOURCE = {
  /** A written name, e.g. `light.turn_on`. */
  fixed: "fixed",
  /** A template: HA works the name out when it runs, any action is possible. */
  template: "template",
  /** `!input`: the user picks the action when filling in. */
  input: "input",
} as const;
export type FlowActionSource = (typeof FLOW_ACTION_SOURCE)[keyof typeof FLOW_ACTION_SOURCE];

export type FlowAction = {
  /** The action (`hassio.addon_stdin`), the template as plain text, or the input's key. */
  action: string;
  source: FlowActionSource;
  /** Reaches beyond devices: other apps, the system, files, commands or the network. */
  isPowerful: boolean;
  /** Where in the recipe's flow (paths as the flow view uses them), at most `MAX_ACTION_PATHS`. */
  paths: string[];
};

export type FlowActions = {
  /** Powerful ones first, then in the order of the flow; at most `MAX_FLOW_ACTIONS`. */
  actions: FlowAction[];
  /** Entries left out beyond `MAX_FLOW_ACTIONS` (never a powerful one while there is room). */
  hiddenCount: number;
};

export const MAX_FLOW_ACTIONS = 300;
export const MAX_ACTION_PATHS = 20;
const MAX_TEMPLATE_LENGTH = 200;

/**
 * Whole domains that reach beyond devices: add-ons and the Supervisor, shell and Python, HTTP calls,
 * HA itself (restart, reload, check config), the recorder's database, downloads, backups.
 */
export const POWERFUL_DOMAINS: ReadonlySet<string> = new Set([
  "hassio",
  "shell_command",
  "python_script",
  "pyscript",
  "rest_command",
  "homeassistant",
  "recorder",
  "downloader",
  "backup",
]);

/** Single actions of otherwise harmless domains that write files. */
export const POWERFUL_ACTIONS: ReadonlySet<string> = new Set(["camera.snapshot", "camera.record"]);

/** The step keys that name an action; HA lowercases the name. */
const ACTION_KEYS = ["action", "service", "service_template"] as const;
/** Parts of a step that are data for the action, never steps: a notification's `actions` live here. */
const DATA_KEYS: ReadonlySet<string> = new Set([
  "data",
  "data_template",
  "target",
  "event_data",
  "event_data_template",
  "variables",
]);

export function isPowerfulAction(action: string): boolean {
  const name = action.trim().toLowerCase();
  const domain = name.split(".")[0] ?? "";
  return POWERFUL_DOMAINS.has(domain) || POWERFUL_ACTIONS.has(name);
}

/**
 * The actions a flow calls (the recipe's `flow`, with `InputRef`s).
 *
 * @example flowActions({ actions: [{ action: "hassio.addon_stdin", data: {} }] })
 * // { actions: [{ action: "hassio.addon_stdin", source: "fixed", isPowerful: true, paths: ["actions.0"] }], hiddenCount: 0 }
 */
export function flowActions(flow: Raw): FlowActions {
  const found = new Map<string, FlowAction>();
  // The root's `action`/`actions` is the automation's list of steps, not a step
  for (const key of Object.keys(flow)) {
    if (!DATA_KEYS.has(key)) collect(own(flow, key), key, found);
  }

  const all = [...found.values()];
  const sorted = [
    ...all.filter((item) => item.isPowerful),
    ...all.filter((item) => !item.isPowerful),
  ];
  return {
    actions: sorted.slice(0, MAX_FLOW_ACTIONS),
    hiddenCount: Math.max(0, sorted.length - MAX_FLOW_ACTIONS),
  };
}

function collect(value: unknown, path: string, found: Map<string, FlowAction>): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => collect(item, join(path, index), found));
    return;
  }
  if (!isRecord(value) || isInputRef(value)) return;

  for (const key of ACTION_KEYS) {
    const named = actionOf(own(value, key), key);
    if (named) add(found, named, path);
  }
  for (const key of Object.keys(value)) {
    if (!DATA_KEYS.has(key)) collect(own(value, key), join(path, key), found);
  }
}

function actionOf(value: unknown, key: string): Omit<FlowAction, "paths"> | null {
  if (isInputRef(value)) {
    return { action: value[INPUT_TAG], source: FLOW_ACTION_SOURCE.input, isPowerful: false };
  }
  if (typeof value !== "string" || value.trim() === "") return null;
  if (isTemplate(value) || key === "service_template") {
    // A name HA works out when it runs can be any action
    const text = plainText({ text: value, maxLength: MAX_TEMPLATE_LENGTH });
    return { action: text, source: FLOW_ACTION_SOURCE.template, isPowerful: true };
  }
  const action = plainText({ text: value, maxLength: MAX_TEMPLATE_LENGTH }).toLowerCase();
  return { action, source: FLOW_ACTION_SOURCE.fixed, isPowerful: isPowerfulAction(action) };
}

function add(found: Map<string, FlowAction>, named: Omit<FlowAction, "paths">, path: string): void {
  const id = `${named.source}:${named.action}`;
  const known = found.get(id);
  if (!known) {
    found.set(id, { ...named, paths: [path] });
    return;
  }
  if (known.paths.length < MAX_ACTION_PATHS) known.paths.push(path);
}
