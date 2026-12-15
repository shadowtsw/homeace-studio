// Copied from core/blueprints/flowActions.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { INPUT_TAG, type Selector } from "./blueprintFormat";
import { isInputRef, isRecord, join, own, plainText, walk, type Raw } from "./tree";

/**
 * Which actions a blueprint calls, for "Have a look" before it is imported or used (scene A5): one
 * entry per action, with its places in the flow and the inputs whose default brings it. HA runs any
 * action a blueprint names, like HA's own import; the list lets the user see the strong ones before
 * deciding.
 */

/** How the step names its action. */
export const FLOW_ACTION_SOURCE = {
  /** A written name, e.g. `light.turn_on`. */
  fixed: "fixed",
  /**
   * Anything else HA takes as a name: a template (`{{ }}`, `{% %}`, `{# #}`) that HA works out when
   * it runs, so any action is possible. All of them form one entry.
   */
  template: "template",
  /** `action: !input key`: the user picks the action when filling in. */
  input: "input",
  /** A place for the user's own steps (an input with the `action` selector and no default). */
  steps: "steps",
} as const;
export type FlowActionSource = (typeof FLOW_ACTION_SOURCE)[keyof typeof FLOW_ACTION_SOURCE];

export type FlowAction = {
  /** The action (`hassio.addon_stdin`), the first template as plain text, or the input's key. */
  action: string;
  source: FlowActionSource;
  /** Reaches beyond devices: other apps, the system, files, commands or the network. */
  isPowerful: boolean;
  /** How often it stands in the blueprint (places and defaults), also beyond the listed ones. */
  count: number;
  /** Where in the recipe's flow (paths as the flow view uses them), at most `MAX_ACTION_PATHS`. */
  paths: string[];
  /** Inputs whose default calls it, at most `MAX_ACTION_PATHS`. */
  inputs: string[];
};

export type FlowActions = {
  /**
   * Written powerful names first, then the templates (one entry), the user's own steps, inputs, the
   * rest in the order of the blueprint; at most `MAX_FLOW_ACTIONS`.
   */
  actions: FlowAction[];
  /** Entries left out beyond `MAX_FLOW_ACTIONS`. */
  hiddenCount: number;
};

/** What `flowActions` reads of a recipe. */
export type FlowActionsSource = {
  flow: Raw;
  ingredients: ReadonlyArray<{ key: string; selector: Selector; default?: unknown }>;
};

export const MAX_FLOW_ACTIONS = 300;
export const MAX_ACTION_PATHS = 20;
const MAX_TEMPLATE_LENGTH = 200;

/**
 * Whole domains that reach beyond devices: add-ons and the Supervisor, shell and Python, HTTP calls,
 * HA itself (restart, reload, check config), the recorder's database, downloads, backups, updates,
 * the cloud and MQTT (any message to any device or app on the broker).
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
  "update",
  "cloud",
  "mqtt",
]);

/** Single actions of otherwise harmless domains that write files. */
export const POWERFUL_ACTIONS: ReadonlySet<string> = new Set(["camera.snapshot", "camera.record"]);

/** A written action name as HA takes it (after lowercasing); anything else is a template. */
const ACTION_NAME = /^[a-z0-9_]+\.[a-z0-9_]+$/;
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
/** HA's selector for a list of steps. */
const STEPS_SELECTOR = "action";

/**
 * Whether an action (`domain.service`) reaches beyond devices: its whole domain is one of
 * `POWERFUL_DOMAINS` (shell, add-ons, HA itself …) or it is one of `POWERFUL_ACTIONS` (camera files).
 * Compared in lower case and without surrounding spaces.
 */
export function isPowerfulAction(action: string): boolean {
  const name = action.trim().toLowerCase();
  const domain = name.split(".")[0] ?? "";
  return POWERFUL_DOMAINS.has(domain) || POWERFUL_ACTIONS.has(name);
}

type Named = Pick<FlowAction, "action" | "source" | "isPowerful">;
type Where = { path: string } | { input: string };

/**
 * The actions a recipe calls: in its flow and in the defaults of its inputs (a default list of steps,
 * or the default name of `action: !input key`).
 *
 * @example flowActions({ flow: { actions: [{ action: "hassio.addon_stdin" }] }, ingredients: [] })
 * // { actions: [{ action: "hassio.addon_stdin", source: "fixed", isPowerful: true, count: 1,
 * //   paths: ["actions.0"], inputs: [] }], hiddenCount: 0 }
 */
export function flowActions({ flow, ingredients }: FlowActionsSource): FlowActions {
  const found = new Map<string, FlowAction>();
  const namedByInput = new Set<string>();

  // The root's `action`/`actions` is the automation's list of steps, not a step
  for (const key of Object.keys(flow)) {
    if (!DATA_KEYS.has(key)) collect(own(flow, key), key, found, namedByInput);
  }

  for (const ingredient of ingredients) {
    const where = { input: ingredient.key };
    const value = ingredient.default;
    if (typeof value === "string" && namedByInput.has(ingredient.key)) {
      const named = nameOf(value, "action");
      if (named) add(found, named, where);
    } else if (value !== undefined && value !== null) {
      collectInDefault(value, ingredient.key, found);
    } else if (ingredient.selector.kind === STEPS_SELECTOR) {
      const steps = { action: ingredient.key, source: FLOW_ACTION_SOURCE.steps, isPowerful: false };
      for (const path of placesOf(flow, ingredient.key)) add(found, steps, { path });
    }
  }

  const sorted = [...found.values()].sort((a, b) => rank(a) - rank(b));
  return {
    actions: sorted.slice(0, MAX_FLOW_ACTIONS),
    hiddenCount: Math.max(0, sorted.length - MAX_FLOW_ACTIONS),
  };
}

function rank(item: FlowAction): number {
  if (item.source === FLOW_ACTION_SOURCE.fixed && item.isPowerful) return 0;
  if (item.source === FLOW_ACTION_SOURCE.template) return 1;
  if (item.source === FLOW_ACTION_SOURCE.steps) return 2;
  if (item.source === FLOW_ACTION_SOURCE.input) return 3;
  return 4;
}

function collect(
  value: unknown,
  path: string,
  found: Map<string, FlowAction>,
  namedByInput: Set<string>,
): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => collect(item, join(path, index), found, namedByInput));
    return;
  }
  if (!isRecord(value) || isInputRef(value)) return;

  for (const key of ACTION_KEYS) {
    const name = own(value, key);
    if (isInputRef(name)) namedByInput.add(name[INPUT_TAG]);
    const named = nameOf(name, key);
    if (named) add(found, named, { path });
  }
  for (const key of Object.keys(value)) {
    if (!DATA_KEYS.has(key)) collect(own(value, key), join(path, key), found, namedByInput);
  }
}

/** Steps in an input's default count for that input, not for a place in the flow. */
function collectInDefault(value: unknown, input: string, found: Map<string, FlowAction>): void {
  const steps = new Map<string, FlowAction>();
  collect(value, "", steps, new Set());
  for (const item of steps.values()) {
    for (let index = 0; index < item.count; index += 1) add(found, item, { input });
  }
}

function nameOf(value: unknown, key: string): Named | null {
  if (isInputRef(value)) {
    return { action: value[INPUT_TAG], source: FLOW_ACTION_SOURCE.input, isPowerful: false };
  }
  if (typeof value !== "string" || value.trim() === "") return null;
  const lower = value.toLowerCase();
  if (key !== "service_template" && ACTION_NAME.test(lower)) {
    return { action: lower, source: FLOW_ACTION_SOURCE.fixed, isPowerful: isPowerfulAction(lower) };
  }
  // Not a plain name: HA renders it as a template, so it can become any action
  const text = plainText({ text: value, maxLength: MAX_TEMPLATE_LENGTH });
  return { action: text, source: FLOW_ACTION_SOURCE.template, isPowerful: true };
}

/** Where `!input key` stands in the flow. */
function placesOf(flow: Raw, key: string): string[] {
  const paths: string[] = [];
  walk(flow, (value, path) => {
    if (isInputRef(value) && value[INPUT_TAG] === key) paths.push(path);
  });
  return paths;
}

function add(found: Map<string, FlowAction>, named: Named, where: Where): void {
  // All templates are one entry: many of them must not push the written names out of the list
  const id =
    named.source === FLOW_ACTION_SOURCE.template ? named.source : `${named.source}:${named.action}`;
  let entry = found.get(id);
  if (!entry) {
    entry = { ...named, count: 0, paths: [], inputs: [] };
    found.set(id, entry);
  }
  entry.count += 1;
  const list = "path" in where ? entry.paths : entry.inputs;
  const value = "path" in where ? where.path : where.input;
  if (list.length < MAX_ACTION_PATHS && !list.includes(value)) list.push(value);
}
