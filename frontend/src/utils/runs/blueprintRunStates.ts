import { hasOwn, isInputRef, isRecord, type Raw } from "@/core/blueprints/import/tree";
import type { Run } from "@/services/tracesService";
import type { DisplayBlock, DisplayFlow } from "@/types/editor";

import { runStatesFor, type BlockRunState } from "./runStates";

/**
 * A run on the flow of a blueprint (0.17.3, Fund 55). The page shows the blueprint's flow, HA ran
 * the filled-in one and names its steps by their place there ("action/2/then/0"). Filling in puts a
 * value where a place stands and moves nothing that is fixed, so a fixed block has the same path in
 * both flows (measured, see docs/features/run-history.md). The run is therefore read on the
 * filled-in flow, where HA's count holds (triggers in a list count through), and every fixed block
 * of the blueprint takes the state of the block at its path. A place and what it holds take none.
 * The rule: better no mark than a wrong one.
 */

/** Why blocks stay without a mark: places leave some open, or HA runs other blocks than shown. */
export type RunGap = "places" | "all";

/**
 * The keys a flow keeps its blocks under, each in the spellings HA takes. HA hands out the first
 * one whatever the blueprint's file says (measured: `trigger:` in the file is `triggers` there).
 */
const SECTIONS = [
  ["triggers", "trigger"],
  ["conditions", "condition"],
  ["actions", "action"],
  ["sequence"],
];
const sectionOf = (config: Raw, keys: string[]): unknown =>
  keys.map((key) => config[key]).find((value) => value !== undefined);

/** Keys HA renamed and still takes: its config has `action` where the file says `service`. */
const RENAMED: Record<string, string> = { service: "action", platform: "trigger" };

/** A record with HA's renamed keys in their new spelling, so both spellings compare the same. */
function inNewSpelling(record: Raw): Raw {
  const result: Raw = {};
  for (const [key, value] of Object.entries(record)) {
    const renamed = RENAMED[key];
    result[renamed !== undefined && !(renamed in record) ? renamed : key] = value;
  }
  return result;
}

/** A block id with its section in the spelling HA hands out: "action.1.then.0" is "actions.1.then.0". */
function idInNewSpelling(id: string): string {
  const [head = "", ...rest] = id.split(".");
  const keys = SECTIONS.find((item) => item.includes(head));
  return [keys?.[0] ?? head, ...rest].join(".");
}

/** Whether HA's value stands where the blueprint has this one; a place takes any value. */
function isSameTree(blueprint: unknown, ran: unknown): boolean {
  if (isInputRef(blueprint)) return true;
  if (Array.isArray(blueprint) || Array.isArray(ran)) {
    if (!Array.isArray(blueprint) || !Array.isArray(ran) || blueprint.length !== ran.length) {
      return false;
    }
    return blueprint.every((item, index) => isSameTree(item, ran[index]));
  }
  if (isRecord(blueprint) || isRecord(ran)) {
    if (!isRecord(blueprint) || !isRecord(ran)) return false;
    const [mine, theirs] = [inNewSpelling(blueprint), inNewSpelling(ran)];
    const keys = Object.keys(mine);
    return (
      keys.length === Object.keys(theirs).length &&
      keys.every((key) => key in theirs && isSameTree(mine[key], theirs[key]))
    );
  }
  return blueprint === ran;
}

/**
 * Whether HA runs the blocks the blueprint shows: the filled-in config has the blueprint's triggers,
 * conditions and actions, item for item, with any value in its places, in HA's older or newer
 * spelling. It has not when the automation carries own triggers, conditions or actions beside
 * `use_blueprint` (HA lets them win, probe9), when the page shows another version than the one HA
 * runs ("Wert eintragen …"), or when the file changed and HA has not loaded it again.
 *
 * @param blueprint - The recipe's flow, with its `!input` places.
 * @param ran - The config HA hands out for the automation or script.
 */
export function ranAsBlueprint({ blueprint, ran }: { blueprint: Raw; ran: Raw }): boolean {
  return SECTIONS.every((keys) => isSameTree(sectionOf(blueprint, keys), sectionOf(ran, keys)));
}

const INDEX = /^\d+$/;

/**
 * Whether a block id names an item the blueprint fixes: its path there (the id) leads through no
 * place and ends on none. In a list, a place also stops the items after it: HA takes exactly one item
 * there and refuses a list (measured), and no mark shall hang on that.
 *
 * @example isFixedItem({ actions: [{ delay: 1 }, { "!input": "steps" }] }, "actions.0") // true
 */
function isFixedItem(blueprint: Raw, id: string): boolean {
  let node: unknown = blueprint;

  for (const segment of id.split(".")) {
    if (isInputRef(node)) return false;
    if (Array.isArray(node)) {
      if (!INDEX.test(segment) || node.slice(0, Number(segment)).some(isInputRef)) return false;
      node = node[Number(segment)];
    } else if (isRecord(node) && hasOwn(node, segment)) {
      node = node[segment];
    } else if (segment !== "0" || node === undefined) {
      // One item where HA takes a list is the first of that list; anything else is no path here
      return false;
    }
  }
  return node !== undefined && !isInputRef(node);
}

/**
 * The blocks of a blueprint's flow that are surely the same item in the flow HA runs, and whether
 * these are all of them. A place for own steps is none, whatever form it has: the page shows it as
 * the place, HA runs what it holds.
 */
function sureBlocks({ flow, blueprint }: { flow: DisplayFlow; blueprint: Raw }): {
  ids: Set<string>;
  isComplete: boolean;
} {
  const ids = new Set<string>();
  let isComplete = true;

  const visit = (blocks: DisplayBlock[]): void => {
    for (const block of blocks) {
      if (block.slot === undefined && isFixedItem(blueprint, block.id)) ids.add(block.id);
      else isComplete = false;
      for (const branch of block.branches) visit(branch.blocks);
    }
  };
  visit(flow.triggers);
  visit(flow.conditions);
  visit(flow.actions);

  return { ids, isComplete };
}

export type BlueprintRunStates = {
  /** What the run did with the blocks that are surely the same in HA, by block id. */
  states: Map<string, BlockRunState>;
  /** Every shown block has its state; false when places leave blocks without one. */
  isComplete: boolean;
};

export type BlueprintRunStatesForOptions = {
  run: Run;
  /** The blueprint's flow as the page shows it (`recipeDisplayFlow`). */
  flow: DisplayFlow;
  /** The recipe's flow that `flow` shows, with its `!input` places. */
  blueprint: Raw;
  /**
   * The filled-in flow HA runs: its blocks have HA's values, so a condition reads in the words of
   * the entity filled in, and its triggers count the way HA counts them.
   */
  ranFlow: DisplayFlow;
};

/**
 * What the blocks of a blueprint's flow did in a run of an automation or script made from it. Only
 * call when `ranAsBlueprint` holds for the blueprint and the config behind `ranFlow`.
 */
export function blueprintRunStatesFor({
  run,
  flow,
  blueprint,
  ranFlow,
}: BlueprintRunStatesForOptions): BlueprintRunStates {
  const { ids, isComplete } = sureBlocks({ flow, blueprint });
  // HA's config names a section its newer way where the blueprint's file has the older one
  const shown = new Map([...ids].map((id) => [idInNewSpelling(id), id]));
  const states = new Map<string, BlockRunState>();
  for (const [id, state] of runStatesFor({ run, flow: ranFlow })) {
    const own = shown.get(idInNewSpelling(id));
    if (own !== undefined) states.set(own, state);
  }

  return { states, isComplete };
}
