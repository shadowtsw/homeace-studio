import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { defaultSteps } from "@/core/blueprints/recipe/ownEdit";
import { listOfSteps } from "@/core/blueprints/recipe/placeSteps";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import type { DisplayBlock, FlowChange } from "@/types/editor";
import { applyFlowChange } from "@/utils/flow/flowChanges";
import { plainCopy } from "@/utils/plainCopy";
import { asRecord, isRecord } from "@/utils/record";
import { isTemplate } from "@/utils/flow/valueEditors";

/**
 * Own steps in a blueprint's place (0.17 point 6): a place with the selector `action`, `condition`
 * or `trigger` holds a list of steps the user adds with the app's flow editor. The editor works on a
 * small config of its own (`{ actions: [...] }`), so its changes and paths stay the ones it knows.
 */

/** The list key of a place's own steps in the editor's config; null for no place of steps. */
export type SlotListKey = "actions" | "conditions" | "triggers";

const LIST_OF_SELECTOR: Readonly<Record<string, SlotListKey>> = {
  action: "actions",
  condition: "conditions",
  trigger: "triggers",
};

export function slotListKey(ingredient: Pick<Ingredient, "selector">): SlotListKey | null {
  return LIST_OF_SELECTOR[ingredient.selector.kind] ?? null;
}

/**
 * Every step the places for own steps hold, their defaults and the values given (0.17.3): the page
 * names them in words, so the words of device blocks among them get loaded.
 */
export function stepsOfPlaces(
  ingredients: readonly Ingredient[],
  values: Record<string, unknown> | undefined,
): unknown[] {
  return (
    ingredients
      .filter((item) => item.field === FIELD_KIND.slot)
      // Plain copies: the recipe is reactive, and the core copies with structuredClone
      .flatMap((item) => [
        ...defaultSteps(plainCopy(item)),
        ...listOfSteps(plainCopy(values?.[item.key] ?? null)),
      ])
  );
}

/**
 * The editor's config for a place: its steps under the list key. A step that is no mapping stays
 * in it (a formula as text among conditions), so a change elsewhere in the place saves it as it was.
 */
export function laneConfig(listKey: SlotListKey, value: unknown): Record<string, unknown> {
  return { [listKey]: listOfSteps(value) };
}

/**
 * One change of the editor applied to the steps; the new list, or undefined when it is empty (the
 * value is left out then, so HA takes the place's default).
 */
export function applyStepChange({
  listKey,
  value,
  change,
}: {
  listKey: SlotListKey;
  value: unknown;
  change: FlowChange;
}): unknown[] | undefined {
  const config = applyFlowChange({ config: laneConfig(listKey, value), change: plainCopy(change) });
  const steps = listOfSteps(config[listKey]);
  return steps.length > 0 ? plainCopy(steps) : undefined;
}

/**
 * What a place's steps carry before their id on the page (`slot:<key>:actions.0`). Everything the
 * lane keeps or changes by a block (folding, the event line, describing, the place a drag lands)
 * works with the id without it, the block's place in the steps (review 16.12., findings 8–10).
 */
export const laneIdPrefix = (slotKey: string): string => `slot:${slotKey}:`;

/**
 * Block ids of a place's steps, apart from the blueprint's own blocks around it (both start at
 * `actions.0`): the page finds a block by its id.
 */
export function laneBlocks(blocks: DisplayBlock[], slotKey: string): DisplayBlock[] {
  const prefix = laneIdPrefix(slotKey);
  const visit = (block: DisplayBlock): DisplayBlock => ({
    ...block,
    id: prefix + block.id,
    branches: block.branches.map((branch) => ({ ...branch, blocks: branch.blocks.map(visit) })),
  });
  return blocks.map(visit);
}

/** The keys of a target, which old configs put next to the action instead of in `target`. */
const TARGET_PARTS = ["entity_id", "device_id", "area_id", "floor_id", "label_id"] as const;

/**
 * The target of an action step, to name it on a place's tile (0.17.3, Fund 98): `target`, else the
 * keys of a target beside the action (old configs); null for a step without one, a scene's (named
 * by its scene already) and one whose target is a formula or an ingredient (no names to give).
 */
export function stepTargetOf(block: DisplayBlock): Record<string, unknown> | null {
  const raw = asRecord(block.raw);
  if (raw.action === undefined && raw.service === undefined) return null;
  if (stepTitleOf(block) !== block.title) return null;
  const beside = Object.fromEntries(
    TARGET_PARTS.filter((key) => raw[key] !== undefined).map((key) => [key, raw[key]]),
  );
  const target = raw.target === undefined ? beside : raw.target;
  if (!isRecord(target) || Object.keys(target).length === 0 || !isPlain(target)) return null;
  return target;
}

/** IDs as text, in a target's keys or lists; no formula among them. */
function isPlain(value: unknown): boolean {
  if (Array.isArray(value)) return value.every(isPlain);
  if (typeof value === "string") return !isTemplate(value);
  return isRecord(value) && Object.values(value).every(isPlain);
}

/** HA's action that activates a scene; its short form is `scene: scene.x`. */
const SCENE_ACTION = "scene.turn_on";

/**
 * A step in words (a place's tile, "Leer gelassen: …"): its title in the flow. A scene's step is
 * named by its scene instead, as the chip of its row names it (Fund 90): HA's title for it is only
 * "Aktivieren", where a script's step is titled with the script's name.
 */
export function stepTitleOf(block: DisplayBlock): string {
  const raw = asRecord(block.raw);
  const action = raw.action ?? raw.service;
  const isScene = action === SCENE_ACTION || (action === undefined && "scene" in raw);
  // The chip of the scenes: an entity chip without a label (areas and the like have one)
  const scenes = isScene
    ? block.chips.find((chip) => chip.kind === "entity" && !chip.label && !chip.isMissing)
    : undefined;
  return scenes?.text || block.title;
}
