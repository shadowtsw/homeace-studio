// Copied from core/blueprints/recipe/unfinished.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { WAIT_BRANCH } from "../../flow/waitBranches";
import { FIELD_KIND } from "../import/blueprintFormat";
import { isInputRef, join, own, type Raw } from "../import/tree";
import { listOfSteps } from "./placeSteps";
import type { Recipe } from "./recipe";
import {
  isGiven,
  isPlainRecord,
  listedNeeds,
  missingIn,
  STEP_SECTION,
  type StepNeeds,
  type StepSection,
} from "./stepNeeds";

/**
 * Steps that are not filled in yet (0.17.2, Fund 73): a template without its formula, a state trigger
 * without its entity. Home Assistant refuses to load a flow with one, so every automation on that
 * version would stand still without a word. Saving waits for them.
 *
 * Only what every Home Assistant since 2025.8 refuses is listed here, read from its schemas and
 * measured in scripts/ha-check ("unfinished steps"): nobody is treated more strictly than by HA. So an
 * action without its data is fine (HA takes it), an empty text is a value, and a kind not listed
 * says nothing. A step switched off (`enabled: false`) counts like any other: HA refuses it as well.
 */

export type UnfinishedStep = {
  /** Where it stands: "conditions.0", "actions.2.then.0"; inside `place` in the place's default. */
  path: string;
  section: StepSection;
  /** "template", "numeric_state", "light.turned_on"; of an action its key ("delay"). */
  kind: string;
  /** What is missing; "target" for a step without one. */
  fields: string[];
  /** The place for own steps whose default holds the step, by key; null in the flow itself. */
  place: string | null;
};

/** Actions whose own value HA needs; all others take nothing as well (`stop`, a reply). */
const ACTION_VALUES = ["delay", "wait_template", "scene", "event"] as const;
const REPEAT_KINDS = ["count", "for_each", "while", "until"] as const;
/** HA takes these without conditions, as null as well (2026.12.3; `count` and `for_each` not). */
const REPEAT_OPEN = ["while", "until"];
const GROUPS = ["and", "or", "not"] as const;
/** Deeper than any real flow, as in core/flow. */
const MAX_DEPTH = 64;

type Walk = {
  section: StepSection;
  value: unknown;
  path: string;
  place: string | null;
  depth: number;
};

export type UnfinishedOptions = {
  /** What a kind HA describes itself cannot do without (its catalog); null when not known. */
  describedNeeds?: (section: StepSection, kind: string) => StepNeeds | null;
};

/** The steps of an automation's or script's config that are not filled in, in the flow's order. */
export function unfinishedInFlow(flow: Raw, options: UnfinishedOptions = {}): UnfinishedStep[] {
  const found: UnfinishedStep[] = [];
  for (const [section, keys] of FLOW_LISTS) {
    const key = keys.find((name) => name in flow);
    if (key === undefined) continue;
    visitList({ section, value: flow[key], path: key, place: null, depth: 0 }, options, found);
  }
  return found;
}

const FLOW_LISTS: readonly [StepSection, readonly string[]][] = [
  [STEP_SECTION.trigger, ["triggers", "trigger"]],
  [STEP_SECTION.condition, ["conditions", "condition"]],
  [STEP_SECTION.action, ["actions", "action"]],
  [STEP_SECTION.action, ["sequence"]],
];

/** The same for a recipe: its flow, then the defaults of its places for own steps. */
export function unfinishedSteps(
  recipe: Pick<Recipe, "flow" | "ingredients">,
  options: UnfinishedOptions = {},
): UnfinishedStep[] {
  const found = unfinishedInFlow(recipe.flow, options);
  for (const { field, selector, key, default: value } of recipe.ingredients) {
    if (field !== FIELD_KIND.slot || value === undefined) continue;
    const section = own(STEP_SECTION, selector.kind) as StepSection | undefined;
    if (section) visitList({ section, value, path: "", place: key, depth: 0 }, options, found);
  }
  return found;
}

function visitList(walk: Walk, options: UnfinishedOptions, found: UnfinishedStep[]): void {
  if (walk.depth > MAX_DEPTH || isInputRef(walk.value)) return;
  const depth = walk.depth + 1;
  // An entry that holds nothing is no step: HA has nothing to check there either
  const items = Array.isArray(walk.value) ? walk.value : listOfSteps(walk.value);
  items.forEach((item, index) => {
    if (!isPlainRecord(item)) return;
    const step = { ...walk, value: item, path: join(walk.path, index), depth };
    if (walk.section === STEP_SECTION.trigger) visitTrigger(step, item, options, found);
    else if (walk.section === STEP_SECTION.condition) visitCondition(step, item, options, found);
    else visitAction(step, item, options, found);
  });
}

function check(walk: Walk, step: Raw, kind: string, options: UnfinishedOptions): UnfinishedStep[] {
  const { section, path, place } = walk;
  const needs = listedNeeds(section, kind) ?? options.describedNeeds?.(section, kind) ?? null;
  const fields = needs ? missingIn(step, needs) : [];
  return fields.length > 0 ? [{ path, section, kind, fields, place }] : [];
}

function visitTrigger(
  walk: Walk,
  step: Raw,
  options: UnfinishedOptions,
  found: UnfinishedStep[],
): void {
  if (Array.isArray(step.triggers)) {
    visitList({ ...walk, value: step.triggers, path: join(walk.path, "triggers") }, options, found);
    return;
  }
  const kind = own(step, "trigger") ?? own(step, "platform");
  if (typeof kind === "string") found.push(...check(walk, step, kind, options));
}

function visitCondition(
  walk: Walk,
  step: Raw,
  options: UnfinishedOptions,
  found: UnfinishedStep[],
): void {
  const kind = own(step, "condition");
  const section = STEP_SECTION.condition;
  const inner = (key: string) =>
    visitList({ ...walk, section, value: step[key], path: join(walk.path, key) }, options, found);

  if (Array.isArray(kind)) return inner("condition");
  if (typeof kind !== "string") {
    for (const group of GROUPS) if (group in step) inner(group);
    return;
  }
  if ((GROUPS as readonly string[]).includes(kind)) return inner("conditions");
  found.push(...check({ ...walk, section }, step, kind, options));
}

function visitAction(
  walk: Walk,
  step: Raw,
  options: UnfinishedOptions,
  found: UnfinishedStep[],
): void {
  if ("action" in step || "service" in step || "device_id" in step) return;
  if ("condition" in step || GROUPS.some((group) => group in step)) {
    return visitCondition(walk, step, options, found);
  }
  const { path, place, section } = walk;
  const lists = (within: Raw, at: string, names: readonly (readonly [string, StepSection])[]) => {
    for (const [key, of] of names) {
      const list = { ...walk, section: of, value: own(within, key), path: join(at, key) };
      if (key in within) visitList(list, options, found);
    }
  };

  // The step's own value, then the lists inside it
  for (const kind of ACTION_VALUES) {
    if (kind in step && step[kind] === null) {
      found.push({ path, section, kind, fields: [kind], place });
    }
  }
  lists(step, path, IF_LISTS);
  if (Array.isArray(step.choose)) {
    step.choose.forEach((option, index) => {
      if (isPlainRecord(option)) lists(option, join(join(path, "choose"), index), OPTION_LISTS);
    });
  }
  lists(step, path, ACTION_LISTS);
  const { repeat } = step;
  if (!isPlainRecord(repeat)) return;
  const isKind = (key: string) =>
    isGiven(own(repeat, key)) || (REPEAT_OPEN.includes(key) && Object.hasOwn(repeat, key));
  if (!REPEAT_KINDS.some(isKind)) {
    found.push({ path, section, kind: "repeat", fields: ["count"], place });
  }
  lists(repeat, join(path, "repeat"), REPEAT_LISTS);
}

const { condition, action, trigger } = STEP_SECTION;
const IF_LISTS = [
  ["if", condition],
  ["then", action],
  ["else", action],
] as const;
const ACTION_LISTS = [
  ["default", action],
  ["parallel", action],
  ["sequence", action],
  ["wait_for_trigger", trigger],
  [WAIT_BRANCH.complete, action],
  [WAIT_BRANCH.timeout, action],
] as const;
const OPTION_LISTS = [
  ["conditions", condition],
  ["sequence", action],
] as const;
const REPEAT_LISTS = [
  ["while", condition],
  ["until", condition],
  ["sequence", action],
] as const;
