import { FIELD_KIND, INPUT_TAG } from "@/core/blueprints/import/blueprintFormat";
import { variablesIn } from "@/core/blueprints/import/formulas";
import {
  isDeviceBesideEntityBlock,
  isPinnedDeviceBlock,
  type Ingredient,
  type Recipe,
} from "@/core/blueprints/recipe/recipe";
import { readThingFilter } from "@/core/blueprints/import/selectors";
import { inputRef, isInputRef, isRecord, isTemplate, type Raw } from "@/core/blueprints/import/tree";
import type { BlockChip, DisplayBlock, DisplayFlow, StateSource } from "@/types/editor";
import { toDisplayFlow, type ToDisplayFlowOptions } from "@/utils/flow/toDisplayFlow";

/**
 * A recipe's flow in the app's own flow view (0.17 scene A2): every place of an ingredient becomes
 * a chip named by the ingredient, every place for own steps a block of its own, every formula a chip
 * that names the ingredients it reads. The flow view itself stays as it is: the places travel through
 * it as marker texts, which are taken back here.
 */

/** Stands for an input while the flow view builds its chips; never shown, never saved. */
const MARK = "homeace_input.";
const MARK_FIND = /homeace_input\.([A-Za-z0-9_-]+)/;
/** A place for own steps, as an item of its list. */
const SLOT_KEY = "homeace_slot";
/**
 * How the place stood in the blueprint, so it goes back the same way: the whole list (`then: !input
 * x`, `whole`) or a step of its own (`- sequence: !input x`, `sequence`, the way HomeAce makes one,
 * 0.17-Fund 15). A plain `- !input x` in a list has none.
 */
const SLOT_FORM = "homeace_slot_form";
const SLOT_FORMS = { whole: "whole", sequence: "sequence" } as const;

/** The flow with every `!input` replaced by a marker the flow view can show. */
export function markedFlow(recipe: Recipe): Raw {
  const slots = new Set(
    recipe.ingredients.filter((item) => item.field === FIELD_KIND.slot).map((item) => item.key),
  );
  return mark({ value: recipe.flow, parentKey: null, isInList: false, slots }) as Raw;
}

function mark({
  value,
  parentKey,
  isInList,
  slots,
}: {
  value: unknown;
  parentKey: string | null;
  isInList: boolean;
  slots: ReadonlySet<string>;
}): unknown {
  if (isInputRef(value)) {
    const key = value[INPUT_TAG];
    if (slots.has(key)) {
      return isInList ? { [SLOT_KEY]: key } : [{ [SLOT_KEY]: key, [SLOT_FORM]: SLOT_FORMS.whole }];
    }
    // A whole target is shown like a target that names entities
    return parentKey === "target" ? { entity_id: MARK + key } : MARK + key;
  }
  if (Array.isArray(value)) {
    return value.map((item) => {
      // A step that only runs a place shows as the place itself
      const sequence = isRecord(item) && Object.keys(item).length === 1 ? item.sequence : null;
      if (isInputRef(sequence) && slots.has(sequence[INPUT_TAG])) {
        return { [SLOT_KEY]: sequence[INPUT_TAG], [SLOT_FORM]: SLOT_FORMS.sequence };
      }
      return mark({ value: item, parentKey, isInList: true, slots });
    });
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        mark({ value: item, parentKey: key, isInList: false, slots }),
      ]),
    );
  }
  return value;
}

/**
 * The way back from `markedFlow` (0.17 scene E2: the app's flow editor changed the marked flow):
 * markers become `!input` again, a list holding only a slot item becomes the slot input itself.
 * A target that only names a marker becomes the whole target input only for an ingredient that is a
 * target (`targetKeys`); for an entity it stays `target: { entity_id: !input … }`, since HA takes
 * no target that is a plain text.
 */
export function unmarkedFlow(config: Raw, targetKeys: ReadonlySet<string> = new Set()): Raw {
  return unmark(config, targetKeys) as Raw;
}

/** Ingredients that stand for a whole target (selector "target"). */
export function targetKeysOf(recipe: Recipe): Set<string> {
  return new Set(
    recipe.ingredients.filter((item) => item.selector.kind === "target").map((item) => item.key),
  );
}

function unmark(value: unknown, targetKeys: ReadonlySet<string>): unknown {
  if (typeof value === "string") {
    const found = MARK_WHOLE.exec(value);
    return found ? inputRef(found[1] ?? "") : value;
  }
  if (Array.isArray(value)) {
    const only = value.length === 1 ? value[0] : undefined;
    if (slotOf(only) !== null && formOf(only) !== SLOT_FORMS.sequence) {
      return inputRef(slotOf(only) ?? "");
    }
    return value.map((item) => {
      const slot = slotOf(item);
      if (slot === null) return unmark(item, targetKeys);
      // Next to other steps a place is a step of its own: HA takes no list inside a list
      return formOf(item) === null ? inputRef(slot) : { sequence: inputRef(slot) };
    });
  }
  if (isRecord(value)) {
    const keys = Object.keys(value);
    const only = keys.length === 1 && keys[0] === "entity_id" ? value.entity_id : undefined;
    const whole = typeof only === "string" ? MARK_WHOLE.exec(only) : null;
    if (whole && targetKeys.has(whole[1] ?? "")) return inputRef(whole[1] ?? "");
    return Object.fromEntries(keys.map((key) => [key, unmark(value[key], targetKeys)]));
  }
  return value;
}

/** A marker standing for an input, the whole text. */
const MARK_WHOLE = /^homeace_input\.([A-Za-z0-9_-]+)$/;
/** Every marker in a text (a block's sentence: "Wenn homeace_input.lamp ausgeschaltet ist"). */
const MARK_ALL = /homeace_input\.([A-Za-z0-9_-]+)/g;

/** The marker of an input, as the flow view gets it (a target that names it, a value). */
export function markOf(key: string, { isTarget = false } = {}): unknown {
  return isTarget ? { entity_id: MARK + key } : MARK + key;
}

export type RecipeFlowOptions = Omit<ToDisplayFlowOptions, "flow"> & {
  recipe: Recipe;
  entityNames: Record<string, string>;
  /** Registry ID → entity ID, for device blocks that name their entity by it (fixed in the recipe). */
  deviceEntities?: Record<string, string | null>;
  /** Device ID → name, for devices fixed in the recipe. */
  deviceNames?: Record<string, string | null>;
  /**
   * What a place shows in a block's sentence while filling in or changing values (A3, A4): the
   * value, or null for the ingredient's name, like its chip (0.17 demo finding 5).
   */
  placeText?: (key: string) => string | null;
  /** The value of an ingredient while filling in or changing values (A3, A4), for HA's words. */
  ingredientValue?: (key: string) => unknown;
};

/** Entity IDs in a value: one, or a list (a selector with `multiple`). */
function entityIdsIn(value: unknown): string[] {
  const list = Array.isArray(value) ? value : [value];
  return list.filter((item): item is string => typeof item === "string" && item.includes("."));
}

/**
 * Where HA's words for the states of an ingredient are (review finding R36-5: a recipe showed
 * "zu on" where the automation said "zu Nass"): at the entity filled in (or its default), else at
 * what its selector allows, the device class before the domain, like an entity's own places.
 *
 * @example placesOfIngredient({ selector: { kind: "entity", options: { filter: [{ domain:
 *   "binary_sensor", device_class: "moisture" }] } } })
 *   // [["binary_sensor.moisture", "binary_sensor"]]
 */
export function placesOfIngredient(ingredient: Pick<Ingredient, "selector">): string[][] {
  // A selector without options (a hand-written or old recipe) allows anything: no places
  if (!isRecord(ingredient.selector.options)) return [];
  return readThingFilter(ingredient.selector).entities.flatMap((filter) => {
    if (filter.deviceClasses.length === 0) return filter.domains.map((domain) => [domain]);
    return filter.domains.flatMap((domain) =>
      filter.deviceClasses.map((deviceClass) => [`${domain}.${deviceClass}`, domain]),
    );
  });
}

/** `of` with the markers of ingredients turned into what they stand for. */
function resolvedSource({
  of,
  recipe,
  ingredientValue,
}: {
  of: StateSource;
  recipe: Recipe;
  ingredientValue?: (key: string) => unknown;
}): StateSource {
  const entityIds: string[] = [];
  const places: string[][] = [...(of.places ?? [])];
  for (const entityId of of.entityIds) {
    const key = MARK_WHOLE.exec(entityId)?.[1];
    const ingredient = key ? recipe.ingredients.find((item) => item.key === key) : undefined;
    if (!key || !ingredient) {
      if (!key) entityIds.push(entityId);
      continue;
    }
    const filledIn = entityIdsIn(ingredientValue?.(key) ?? ingredient.default);
    if (filledIn.length > 0) entityIds.push(...filledIn);
    else places.push(...placesOfIngredient(ingredient));
  }
  return { ...of, entityIds, places };
}

/** The recipe's flow as blocks: ingredient chips (`input`), formulas (`formula`), slots (`slot`). */
export function recipeDisplayFlow({
  recipe,
  entityNames,
  deviceEntities = {},
  deviceNames = {},
  placeText,
  ingredientValue,
  ...options
}: RecipeFlowOptions): DisplayFlow {
  const names = Object.fromEntries(recipe.ingredients.map((item) => [item.key, item.name]));
  const targetKeys = targetKeysOf(recipe);
  const byVariable = new Map<string, string>();
  for (const item of recipe.ingredients) {
    for (const bridge of item.bridges ?? []) byVariable.set(bridge.variable, item.key);
  }

  // HA's words for states and attributes look where an ingredient's entity would have them
  const resolve = (of: StateSource): StateSource => resolvedSource({ of, recipe, ingredientValue });
  const { stateText, attributeText } = options;
  const display = toDisplayFlow({
    ...options,
    ...(stateText && {
      stateText: ({ state, of }) => stateText({ state, of: of && resolve(of) }),
    }),
    ...(attributeText && {
      attributeText: ({ attribute, of }) => attributeText({ attribute, of: resolve(of) }),
    }),
    flow: {
      entityId: "",
      kind: recipe.domain,
      config: markedFlow(recipe),
      entityNames,
      deviceEntities,
      deviceNames,
      isEditable: false,
    },
  });

  // A sentence names a place the way its chip does: the value, else the ingredient's name
  const sentence = (text: string): string =>
    text.replace(MARK_ALL, (marker, key: string) => placeText?.(key) ?? names[key] ?? key);

  const chip = (item: BlockChip): BlockChip => {
    const found = MARK_FIND.exec([item.text, ...(item.items ?? [])].join(" "));
    if (found) {
      const key = found[1] ?? "";
      return { ...item, text: names[key] ?? key, items: undefined, input: key };
    }
    const formula = formulaInputs({ text: item.text, byVariable });
    return formula.length > 0 ? { ...item, formula } : item;
  };

  const block = (item: DisplayBlock): DisplayBlock => {
    const slot = slotOf(item.raw);
    if (slot !== null) {
      return {
        ...item,
        slot,
        title: names[slot] ?? slot,
        isUnknown: false,
        chips: [],
        defaults: [],
      };
    }
    const pinned = pinnedDeviceOf(item.raw);
    const beside = deviceBesideEntityOf(unmark(item.raw, targetKeys));
    return {
      ...item,
      ...(pinned === null ? {} : { pinnedDevice: deviceNames[pinned] ?? pinned }),
      ...(beside === null ? {} : { deviceBesideEntity: deviceNames[beside] ?? beside }),
      title: sentence(item.title),
      // "Technische Details" of a read-only block show the blueprint's own form (`!input`)
      raw: unmark(item.raw, targetKeys),
      chips: item.chips.map(chip),
      defaults: item.defaults.map(chip),
      branches: item.branches.map((branch) => ({
        ...branch,
        label: sentence(branch.label),
        blocks: branch.blocks.map(block),
      })),
    };
  };

  return {
    ...display,
    triggers: display.triggers.map(block),
    conditions: display.conditions.map(block),
    actions: display.actions.map(block),
  };
}

/** The fixed device of a block that names its entity by registry ID; null for any other block. */
function pinnedDeviceOf(raw: unknown): string | null {
  if (!isPinnedDeviceBlock(raw)) return null;
  const device = raw.device_id;
  return typeof device === "string" && !device.startsWith(MARK) ? device : null;
}

/**
 * The fixed device of a device block whose entity is an ingredient; null for any other block (also
 * when the entity is fixed: then "swappable" would be wrong, or the device is an ingredient itself).
 */
function deviceBesideEntityOf(raw: unknown): string | null {
  if (!isDeviceBesideEntityBlock(raw) || !isInputRef(raw.entity_id)) return null;
  return typeof raw.device_id === "string" ? raw.device_id : null;
}

/** How a place stood in the blueprint; null for a plain `- !input x` in a list. */
function formOf(raw: unknown): string | null {
  if (!isRecord(raw)) return null;
  const form = raw[SLOT_FORM];
  return typeof form === "string" ? form : null;
}

function slotOf(raw: unknown): string | null {
  if (!isRecord(raw)) return null;
  const key = raw[SLOT_KEY];
  return typeof key === "string" ? key : null;
}

/** The ingredients a formula reads through their variables, in order. */
function formulaInputs({
  text,
  byVariable,
}: {
  text: string;
  byVariable: ReadonlyMap<string, string>;
}): string[] {
  if (!isTemplate(text)) return [];
  const keys = variablesIn(text)
    .map((name) => byVariable.get(name))
    .filter((key): key is string => key !== undefined);
  return [...new Set(keys)];
}

/** Every place of an ingredient in a flow, in the order the view shows them (blocks and chips). */
export type RecipePlace = { key: string; blockId: string; isLane?: true };

/** The places of the ingredients, top to bottom: chips, formulas and slots. */
export function placesIn(flow: DisplayFlow): RecipePlace[] {
  const places: RecipePlace[] = [];
  const visit = (block: DisplayBlock): void => {
    if (block.slot) places.push({ key: block.slot, blockId: block.id, isLane: true });
    for (const item of [...block.chips, ...block.defaults]) {
      if (item.input) places.push({ key: item.input, blockId: block.id });
      for (const key of item.formula ?? []) places.push({ key, blockId: block.id });
    }
    for (const branch of block.branches) branch.blocks.forEach(visit);
  };
  [...flow.triggers, ...flow.conditions, ...flow.actions].forEach(visit);
  return places;
}

/** How many steps a flow shows, branches included (for "Ablauf · 12 Schritte"). */
export function countBlocks(flow: DisplayFlow): number {
  const count = (blocks: DisplayBlock[]): number =>
    blocks.reduce(
      (sum, block) =>
        sum + 1 + block.branches.reduce((inner, branch) => inner + count(branch.blocks), 0),
      0,
    );
  return count(flow.triggers) + count(flow.conditions) + count(flow.actions);
}
