// Copied from core/blueprints/recipe/recipe.ts by scripts/sync-core.mjs. Edit it there and run the script.
import {
  BLUEPRINT_DOMAIN,
  FIELD_KIND,
  INPUT_TAG,
  type BlueprintDomain,
  type BlueprintInput,
  type BlueprintModel,
  type BlueprintSection,
  type FieldKind,
  type Selector,
} from "../import/blueprintFormat";
import { ENTITY_ID, ENTITY_ID_IN_QUOTES, SHARED_ENTITIES } from "../../entityId";
import { entityIdsAsValue } from "../form/entityValues";
import { addBridges, bridgesIn, isJinjaName, useVariableForEntity } from "../import/formulas";
import { readBlueprint } from "../import/readBlueprint";
import { fieldOf, THING_SELECTORS } from "../import/selectors";
import { substitute, type SubstituteResult } from "../form/substitute";
import {
  hiddenInputs,
  visibilityInputs,
  withoutEmptyValues,
  type Visible,
} from "../import/visibility";
import {
  copyTree,
  hasOwn,
  inputRef,
  isInputRef,
  isRecord,
  isTemplate,
  own,
  valueAt,
  walk,
  type Raw,
} from "../import/tree";

/**
 * The recipe ("Rezept"): HomeAce's form of a blueprint. Its places are named by the ingredient's
 * key, never by an entity ID (ground for pool #24); the automation made from it has the IDs. A
 * recipe comes from a blueprint (`recipeFromBlueprint`) or from an automation (`recipeFromAutomation`,
 * scene B) and goes back to a blueprint (`blueprintTree`) or to a filled-in config (`fillRecipe`).
 *
 * Formulas read ingredients by a variable; the recipe keeps that name with the ingredient and leaves
 * the bridge (`variables: { x: !input x }`) out of its flow. Writing the blueprint adds it again.
 */
export const RECIPE_FORMAT_VERSION = 1;

export const INGREDIENT_ROLE = { required: "required", optional: "optional" } as const;
export type IngredientRole = (typeof INGREDIENT_ROLE)[keyof typeof INGREDIENT_ROLE];

export type Ingredient = {
  key: string;
  name: string;
  description: string;
  selector: Selector;
  field: FieldKind;
  role: IngredientRole;
  /** Only for optional ones; the value when none is given. */
  default?: unknown;
  section: string | null;
  /**
   * The variables formulas read it by, when they do. Mostly one; real blueprints bind one input to
   * two names, or in `trigger_variables` and `variables` at once (a template trigger renders before
   * `variables` exist).
   */
  bridges?: IngredientBridge[];
  /**
   * `visible` as the blueprint has it (HA 2026.11): shown only while its conditions hold. Kept as
   * written and written again; HomeAce has no editor for it.
   */
  visible?: Visible;
};

export type IngredientBridge = { variable: string; isTriggerVariable?: boolean };

export type Recipe = {
  formatVersion: typeof RECIPE_FORMAT_VERSION;
  domain: BlueprintDomain;
  name: string;
  description: string;
  author: string;
  sourceUrl: string;
  minVersion: string;
  ingredients: Ingredient[];
  sections: BlueprintSection[];
  /** The automation or script with `InputRef`s, without bridges and without `blueprint:`. */
  flow: Raw;
};

/**
 * An installed blueprint as a recipe: every input becomes an ingredient (with its field, role and
 * the bridges its formulas read it through), the body becomes the flow with its `!input` places.
 * Reading only; the blueprint is not changed.
 */
export function recipeFromBlueprint(blueprint: BlueprintModel): Recipe {
  const bridges = bridgesIn(blueprint.body);
  const ingredients = blueprint.inputs.map((input): Ingredient => {
    const itsBridges = bridges
      .filter((bridge) => bridge.input === input.key)
      .map(({ variable, isTriggerVariable }): IngredientBridge => ({
        variable,
        ...(isTriggerVariable ? { isTriggerVariable } : {}),
      }));
    return { ...ingredientOf(input), ...(itsBridges.length > 0 ? { bridges: itsBridges } : {}) };
  });

  return {
    formatVersion: RECIPE_FORMAT_VERSION,
    domain: blueprint.domain,
    name: blueprint.name,
    description: blueprint.description,
    author: blueprint.author,
    sourceUrl: blueprint.sourceUrl,
    minVersion: blueprint.minVersion,
    ingredients,
    sections: copyTree(blueprint.sections),
    flow: withoutBridges(blueprint.body),
  };
}

function ingredientOf(input: BlueprintInput): Ingredient {
  return {
    key: input.key,
    name: input.name,
    description: input.description,
    selector: copyTree(input.selector),
    field: input.field,
    role: input.hasDefault ? INGREDIENT_ROLE.optional : INGREDIENT_ROLE.required,
    ...(input.hasDefault ? { default: copyTree(input.default) } : {}),
    section: input.section,
    ...(input.visible !== undefined ? { visible: copyTree(input.visible) } : {}),
  };
}

/** The flow without the variables that only bind one input; an emptied `variables` goes away. */
function withoutBridges(body: Raw): Raw {
  const flow = copyTree(body);
  for (const key of ["trigger_variables", "variables"]) {
    const variables = own(flow, key);
    if (!isRecord(variables)) continue;
    for (const name of Object.keys(variables))
      if (isInputRef(variables[name])) delete variables[name];
    if (Object.keys(variables).length === 0) delete flow[key];
  }
  return flow;
}

/**
 * A recipe from an automation or script (scene B, "Blueprint daraus machen"): everything fixed at
 * first. Name and description come along; `id` stays with the automation.
 */
export function recipeFromAutomation({
  config,
  domain,
}: {
  config: Raw;
  domain: BlueprintDomain;
}): Recipe {
  const flow = copyTree(config);
  for (const key of ["id", "alias", "description", "use_blueprint"]) delete flow[key];

  return {
    formatVersion: RECIPE_FORMAT_VERSION,
    domain,
    name: typeof own(config, "alias") === "string" ? (own(config, "alias") as string) : "",
    description:
      typeof own(config, "description") === "string" ? (own(config, "description") as string) : "",
    author: "",
    sourceUrl: "",
    minVersion: "",
    ingredients: [],
    sections: [],
    flow,
  };
}

/** The blueprint as HA stores it: header, then the flow with the bridges in front. */
export function blueprintTree(recipe: Recipe): Raw {
  const input: Raw = {};
  const definition = (ingredient: Ingredient): Raw => ({
    name: ingredient.name,
    ...(ingredient.description ? { description: ingredient.description } : {}),
    ...(ingredient.role === INGREDIENT_ROLE.optional
      ? { default: copyTree(ingredient.default ?? null) }
      : {}),
    ...(ingredient.selector.kind
      ? { selector: { [ingredient.selector.kind]: copyTree(ingredient.selector.options) } }
      : {}),
    ...(ingredient.visible !== undefined ? { visible: copyTree(ingredient.visible) } : {}),
  });

  // In the author's order: a section stands where its first ingredient stands
  const sectionOf = new Map(
    recipe.sections.flatMap((section) => section.inputs.map((key) => [key, section] as const)),
  );
  const writeSection = (section: BlueprintSection) => {
    const inner: Raw = {};
    for (const key of section.inputs) {
      const ingredient = recipe.ingredients.find((item) => item.key === key);
      if (ingredient) inner[key] = definition(ingredient);
    }
    input[section.key] = {
      ...(section.name ? { name: section.name } : {}),
      ...(section.description ? { description: section.description } : {}),
      ...(section.icon ? { icon: section.icon } : {}),
      ...(section.collapsed ? { collapsed: true } : {}),
      ...(section.visible !== undefined ? { visible: copyTree(section.visible) } : {}),
      input: inner,
    };
  };
  for (const ingredient of recipe.ingredients) {
    const section = sectionOf.get(ingredient.key);
    if (!section) input[ingredient.key] = definition(ingredient);
    else if (!(section.key in input)) writeSection(section);
  }
  for (const section of recipe.sections) if (!(section.key in input)) writeSection(section);

  const header: Raw = {
    name: recipe.name,
    ...(recipe.description ? { description: recipe.description } : {}),
    domain: recipe.domain,
    ...(recipe.author ? { author: recipe.author } : {}),
    ...(recipe.sourceUrl ? { source_url: recipe.sourceUrl } : {}),
    ...(recipe.minVersion ? { homeassistant: { min_version: recipe.minVersion } } : {}),
    input,
  };
  const bridges = recipe.ingredients.flatMap((ingredient) =>
    (ingredient.bridges ?? []).map((bridge) => ({ ...bridge, input: ingredient.key })),
  );

  return { blueprint: header, ...addBridges(copyTree(recipe.flow), bridges) };
}

/** The recipe read back the way HA would read the blueprint written from it. */
export function readRecipeAsBlueprint(recipe: Recipe): BlueprintModel {
  return readBlueprint(blueprintTree(recipe));
}

/**
 * The automation or script a recipe makes with these values, as HA would run it (bridges included).
 * Missing required values are named instead.
 */
export function fillRecipe({
  recipe,
  values,
  own: ownKeys,
}: {
  recipe: Recipe;
  values: Raw;
  own?: Raw;
}): SubstituteResult {
  const blueprint = readRecipeAsBlueprint(recipe);
  return substitute({
    body: blueprint.body,
    inputs: blueprint.inputs,
    sections: blueprint.sections,
    values,
    own: ownKeys ?? {},
  });
}

/**
 * The ingredients HA hides by `visible` with these values (HA 2026.11): HA runs them with their
 * default and never asks for them. Empty values count as not given, as HomeAce stores them.
 */
export function hiddenIngredients({
  recipe,
  values,
}: {
  recipe: Recipe;
  values: Raw;
}): Set<string> {
  const inputs = visibilityInputs({
    inputs: recipe.ingredients.map((item) => ({
      key: item.key,
      section: item.section,
      hasDefault: item.role === INGREDIENT_ROLE.optional,
      ...(item.role === INGREDIENT_ROLE.optional ? { default: item.default } : {}),
      ...(item.visible !== undefined ? { visible: item.visible } : {}),
    })),
    sections: recipe.sections,
  });
  return hiddenInputs({ inputs, values: withoutEmptyValues(values) });
}

// ---- Making and dropping ingredients (scene B, scene E) -----------------------------------------

export const RECIPE_PROBLEM = {
  /** The key is taken, empty or not usable as a name. */
  badKey: "badKey",
  /** A path names no value of the flow. */
  noValue: "noValue",
  /** The places hold different values; one ingredient needs one value. */
  differentValues: "differentValues",
  /** A formula names the entity without quotes; HomeAce cannot replace it safely. */
  formulaNotReplaced: "formulaNotReplaced",
  /** Things (entity, device, target, area …) are never fixed: they differ in every home. */
  thingNeverFixed: "thingNeverFixed",
  /** No ingredient with this key. */
  noIngredient: "noIngredient",
  /** A place for own steps is never fixed. */
  slotNeverFixed: "slotNeverFixed",
  /**
   * Steps that use an ingredient cannot stay as a place's default: HA reads no `!input` inside a
   * default (0.17-Fund 15, way C).
   */
  stepsUseIngredient: "stepsUseIngredient",
} as const;
export type RecipeProblem = (typeof RECIPE_PROBLEM)[keyof typeof RECIPE_PROBLEM];

export type RecipeChange =
  { isOk: true; recipe: Recipe; value?: unknown } | { isOk: false; problem: RecipeProblem };

export type NewIngredient = {
  key: string;
  name: string;
  description?: string;
  selector: Selector;
  role: IngredientRole;
  default?: unknown;
  /** Places of the flow that hold the value (`actions.0.target.entity_id`). */
  paths: string[];
  /** Formulas that name the value as an entity in quotes; they read it by `key` then. */
  formulaPaths?: string[];
  /** The value, when it sits only in formulas (no path holds it). */
  value?: unknown;
};

/**
 * Turns a fixed value into an ingredient: each place gets `!input key`, each formula reads the
 * variable `key` instead of the quoted entity. Answers the value the places had, the value the
 * automation fills in.
 */
export function makeIngredient(recipe: Recipe, wanted: NewIngredient): RecipeChange {
  const isTaken = recipe.ingredients.some((ingredient) => ingredient.key === wanted.key);
  const needsVariable = (wanted.formulaPaths ?? []).length > 0;
  if (
    isTaken ||
    !/^[A-Za-z0-9_][A-Za-z0-9_-]{0,99}$/.test(wanted.key) ||
    (needsVariable && !isJinjaName(wanted.key))
  ) {
    return { isOk: false, problem: RECIPE_PROBLEM.badKey };
  }

  const values = wanted.paths.map((path) => valueAt(recipe.flow, path));
  if (values.some((value) => value === undefined || isInputRef(value)))
    return { isOk: false, problem: RECIPE_PROBLEM.noValue };
  const first = values.length > 0 ? values[0] : wanted.value;
  if (first === undefined) return { isOk: false, problem: RECIPE_PROBLEM.noValue };
  if (values.some((value) => JSON.stringify(value) !== JSON.stringify(first))) {
    return { isOk: false, problem: RECIPE_PROBLEM.differentValues };
  }

  const flow = copyTree(recipe.flow);
  for (const path of wanted.paths) setAt(flow, path, inputRef(wanted.key));
  for (const path of wanted.formulaPaths ?? []) {
    const template = valueAt(flow, path);
    const entityId = typeof first === "string" ? first : "";
    if (!isTemplate(template) || !entityId)
      return { isOk: false, problem: RECIPE_PROBLEM.formulaNotReplaced };
    const replaced = useVariableForEntity({ template, entityId, variable: wanted.key });
    if (replaced.count === 0) return { isOk: false, problem: RECIPE_PROBLEM.formulaNotReplaced };
    setAt(flow, path, replaced.template);
  }

  const ingredient: Ingredient = {
    key: wanted.key,
    name: wanted.name,
    description: wanted.description ?? "",
    selector: copyTree(wanted.selector),
    field: fieldOf(wanted.selector),
    role: wanted.role,
    ...defaultOfWanted(wanted),
    section: null,
    ...(needsVariable ? { bridges: [bridgeOfWanted(wanted)] } : {}),
  };
  return {
    isOk: true,
    recipe: { ...recipe, flow, ingredients: [...recipe.ingredients, ingredient] },
    value: copyTree(first),
  };
}

/** An optional ingredient carries its default (a copy); a required one has none. */
function defaultOfWanted(wanted: NewIngredient): Pick<Partial<Ingredient>, "default"> {
  if (wanted.role !== INGREDIENT_ROLE.optional) return {};
  return { default: copyTree(wanted.default ?? null) };
}

/**
 * The bridge a formula reads the ingredient through. trigger_variables are read everywhere, so one
 * bridge does when a trigger formula reads it.
 */
function bridgeOfWanted(wanted: NewIngredient): IngredientBridge {
  const isTrigger = isInTriggerTemplate(wanted.formulaPaths ?? []);
  return { variable: wanted.key, ...(isTrigger ? { isTriggerVariable: true } : {}) };
}

/** Template triggers render before `variables`; their formulas read `trigger_variables`. */
function isInTriggerTemplate(paths: string[]): boolean {
  return paths.some((path) => /^triggers?\./.test(path));
}

/**
 * "Fest": the ingredient goes away and every place gets this value. Never for things and places
 * for own steps (dummy versions 64/65); a formula keeps reading its variable, now fixed.
 */
export function fixIngredient(
  recipe: Recipe,
  { key, value }: { key: string; value: unknown },
): RecipeChange {
  const ingredient = recipe.ingredients.find((item) => item.key === key);
  if (!ingredient) return { isOk: false, problem: RECIPE_PROBLEM.noIngredient };
  if (THING_SELECTORS.has(ingredient.selector.kind))
    return { isOk: false, problem: RECIPE_PROBLEM.thingNeverFixed };
  if (ingredient.field === FIELD_KIND.slot)
    return { isOk: false, problem: RECIPE_PROBLEM.slotNeverFixed };

  const replace = (node: unknown): unknown => {
    if (isInputRef(node)) return node[INPUT_TAG] === key ? copyTree(value) : node;
    if (Array.isArray(node)) return node.map(replace);
    if (isRecord(node))
      return Object.fromEntries(
        Object.entries(node).map(([name, inner]) => [name, replace(inner)]),
      );
    return node;
  };
  let flow = replace(recipe.flow) as Raw;
  // The formulas still read the variables: they keep the fixed value
  for (const bridge of ingredient.bridges ?? []) {
    const variablesKey = bridge.isTriggerVariable ? "trigger_variables" : "variables";
    const variables = isRecord(own(flow, variablesKey)) ? (own(flow, variablesKey) as Raw) : {};
    flow = { ...flow, [variablesKey]: { [bridge.variable]: copyTree(value), ...variables } };
  }
  const sections = recipe.sections.map((section) => ({
    ...section,
    inputs: section.inputs.filter((input) => input !== key),
  }));
  const ingredients = recipe.ingredients.filter((item) => item.key !== key);
  return { isOk: true, recipe: { ...recipe, flow, sections, ingredients } };
}

/** Sets a value at a dotted path of a tree it owns. */
function setAt(tree: Raw, path: string, value: unknown): void {
  const parts = path.split(".");
  const last = parts.pop() ?? "";
  const parent = valueAt(tree, parts.join("."));
  if (Array.isArray(parent)) parent[Number(last)] = value;
  else if (isRecord(parent) && (hasOwn(parent, last) || !(last in Object.prototype)))
    parent[last] = value;
}

// ---- Things of the home as ingredients (scene B: "Geräte sind immer Zutaten") -------------------

/** A thing the flow names, with every place it sits; `kind` is the selector it needs. */
export type ThingFound = {
  kind: "entity" | "device" | "area" | "target";
  /** The entity ID, device ID or area ID; a target as written. */
  value: unknown;
  paths: string[];
  /** Formulas that name the entity in quotes. */
  formulaPaths: string[];
  /**
   * Formulas that name the entity some other way (`states.light.x`); they keep reading that entity,
   * so the frontend says it when the thing becomes an ingredient.
   */
  otherFormulaPaths: string[];
  /**
   * A device only, for its picker's filter: the domains of the blocks that name it next to an
   * entity (`domain: light`).
   */
  entityDomains?: string[];
  /**
   * A device only, for its picker's filter: the integrations of its device blocks without an entity
   * (`domain: mobile_app` of "Send a notification"; there `domain` names the integration).
   */
  integrations?: string[];
};

/** A domain or integration as HA writes it (`light`, `binary_sensor`, `mobile_app`). */
const DOMAIN = /^[a-z0-9_]+$/;
/** Keys whose value names one thing of the home. */
const THING_KEYS: Record<string, ThingFound["kind"]> = {
  entity_id: "entity",
  device_id: "device",
  area_id: "area",
};
/** An entity registry ID (32 hex): device blocks may name their entity this way. */
export const REGISTRY_ID = /^[0-9a-f]{32}$/;

/**
 * A device block that names its entity by registry ID (0.17, "Geräte-Falle"): HA acts on that entity,
 * whatever device the block names. Its device must stay fixed with it, else an automation from the
 * blueprint with another device would still switch the old one, without a word.
 */
export function isPinnedDeviceBlock(value: unknown): value is Raw & { entity_id: string } {
  return (
    isRecord(value) &&
    own(value, "device_id") !== undefined &&
    typeof own(value, "entity_id") === "string" &&
    REGISTRY_ID.test(own(value, "entity_id") as string)
  );
}

/**
 * A device block (`domain` and `type`) that names its entity by entity ID, or by an ingredient once
 * the entity is one (0.17, Demo-Fund 1). HA acts on the entity only, the device does nothing (lab
 * 13.12. on 2026.12.2: trigger, condition and action alike): the device stays fixed, the entity alone
 * becomes the ingredient, else the blueprint would ask for a device that changes nothing.
 */
export function isDeviceBesideEntityBlock(value: unknown): value is Raw {
  if (!isRecord(value) || own(value, "device_id") === undefined) return false;
  if (own(value, "domain") === undefined || own(value, "type") === undefined) return false;
  const entity = own(value, "entity_id");
  return isInputRef(entity) || (typeof entity === "string" && ENTITY_ID.test(entity));
}

/**
 * Every thing of the home in a flow: entity, device and area IDs by their key, and whole targets
 * (`target:` becomes one target ingredient; a target that only names entities counts as those
 * entities), and helpers in place of a value (`at`, `above`, `below`, … see `entityIdsAsValue`,
 * R36-7). The same value at several places is one thing. The device of a device block that
 * names an entity is no thing here (`isPinnedDeviceBlock`, `isDeviceBesideEntityBlock`). Formulas
 * are searched for quoted entity IDs. Values that are templates, lists of mixed kinds or HA's own
 * entities (`sun.sun`, `zone.home`) stay.
 */
export function thingsIn(flow: Raw): ThingFound[] {
  const found = new Map<string, ThingFound>();
  const add = (kind: ThingFound["kind"], value: unknown, path: string, isFormula = false) => {
    const id = `${kind}:${JSON.stringify(value)}`;
    const thing = found.get(id) ?? {
      kind,
      value,
      paths: [],
      formulaPaths: [],
      otherFormulaPaths: [],
    };
    (isFormula ? thing.formulaPaths : thing.paths).push(path);
    found.set(id, thing);
  };

  // The domain of a device block filters the device's picker: next to an entity it is the entity's
  // domain, in a device block without one (`type`, no `entity_id`) the integration
  const addDeviceFilter = (thing: ThingFound | undefined, path: string) => {
    const block = valueAt(flow, path.split(".").slice(0, -1).join("."));
    if (!thing || !isRecord(block)) return;
    const domain = own(block, "domain");
    if (typeof domain !== "string" || !DOMAIN.test(domain)) return;
    const add = (list: string[] | undefined) => [...new Set([...(list ?? []), domain])];
    if (own(block, "entity_id") !== undefined) thing.entityDomains = add(thing.entityDomains);
    else if (own(block, "type") !== undefined) thing.integrations = add(thing.integrations);
  };

  // The device of a block that names an entity stays fixed: HA acts on the entity alone
  const pinned = new Set<string>();
  walk(flow, (value, path) => {
    if (isPinnedDeviceBlock(value) || isDeviceBesideEntityBlock(value))
      pinned.add(path === "" ? "device_id" : `${path}.device_id`);
  });

  walk(flow, (value, path) => {
    const key = path.split(".").at(-1) ?? "";
    if (pinned.has(path)) return false;
    if (isTemplate(value)) {
      for (const match of value.matchAll(ENTITY_ID_IN_QUOTES)) {
        const entityId = match[1] ?? match[2] ?? "";
        if (!SHARED_ENTITIES.has(entityId)) add("entity", entityId, path, true);
      }
      return false;
    }
    if (key === "target" && isRecord(value) && !isInputRef(value)) {
      // A target that only names entities is the same thing as those entities elsewhere (a lamp in a
      // condition and in the actions is one ingredient with two places)
      const keys = Object.keys(value);
      if (keys.length === 1 && keys[0] === "entity_id" && isThingValue(value.entity_id, "entity")) {
        add("entity", value.entity_id, `${path}.entity_id`);
      } else if (hasThing(value)) add("target", value, path);
      return false;
    }
    // A helper in place of a value (R36-7): `at: input_datetime.x`, `above: input_number.x`
    const asValue = entityIdsAsValue({ key, value });
    if (asValue.length > 0 && !asValue.some((id) => SHARED_ENTITIES.has(id))) {
      add("entity", value, path);
      return false;
    }
    const kind = THING_KEYS[key];
    if (!kind || !isThingValue(value, kind)) return;
    add(kind, value, path);
    if (kind === "device") addDeviceFilter(found.get(`device:${JSON.stringify(value)}`), path);
    return false;
  });

  // A quoted entity in a formula joins the same entity at its plain places
  const things = [...found.values()];
  markOtherMentions(flow, things);
  const byEntity = new Map(
    things
      .filter((thing) => thing.kind === "entity" && thing.paths.length > 0)
      .map((thing) => [thing.value, thing]),
  );
  return things.filter((thing) => {
    if (thing.kind !== "entity" || thing.paths.length > 0) return true;
    const plain = byEntity.get(thing.value);
    if (!plain) return true;
    plain.formulaPaths.push(...thing.formulaPaths);
    return false;
  });
}

/** Formulas that name an entity without quotes (`states.light.x`, `light.x` in a loop). */
function markOtherMentions(flow: Raw, things: ThingFound[]): void {
  const entities = things.filter(
    (thing) => thing.kind === "entity" && typeof thing.value === "string",
  );
  if (entities.length === 0) return;
  walk(flow, (value, path) => {
    if (!isTemplate(value)) return;
    const withoutQuoted = value.replace(ENTITY_ID_IN_QUOTES, "");
    for (const thing of entities) {
      const id = thing.value as string;
      const escaped = id.replace(".", "\\.");
      const mention = new RegExp(`(^|[^a-z0-9_.])(states\\.)?${escaped}(?![a-z0-9_])`);
      if (mention.test(withoutQuoted)) thing.otherFormulaPaths.push(path);
    }
    return false;
  });
}

function isThingValue(value: unknown, kind: ThingFound["kind"]): boolean {
  if (kind !== "entity") return typeof value === "string" && value !== "" && !isTemplate(value);
  const ids = Array.isArray(value) ? value : [value];
  return (
    ids.length > 0 &&
    ids.every((id) => typeof id === "string" && ENTITY_ID.test(id) && !SHARED_ENTITIES.has(id))
  );
}

function hasThing(target: Raw): boolean {
  return ["entity_id", "device_id", "area_id", "floor_id", "label_id"].some((key) => {
    const value = own(target, key);
    return value !== undefined && !isTemplate(value) && value !== "all";
  });
}

/**
 * A key from a name, for ingredients: "Bewegungsmelder Flur" → "bewegungsmelder_flur". Umlauts and ß
 * become ae, oe, ue, ss; everything else that is no letter or digit becomes "_" (one per run); the
 * key is cut at 60 characters; an empty result is "input"; one that would start with a digit gets
 * "input_" in front. A key that is taken gets "_2", "_3" … behind it.
 *
 * @param taken - The keys already in use.
 */
export function keyFromName(name: string, taken: Iterable<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss")
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "input";
  const start = /^[a-z_]/.test(base) ? base : `input_${base}`;
  const used = new Set(taken);
  if (!used.has(start)) return start;
  let number = 2;
  while (used.has(`${start}_${number}`)) number += 1;
  return `${start}_${number}`;
}

/**
 * The selector a found thing needs; an entity keeps its domain as the filter. A device keeps what its
 * blocks need (Demo-Fund 1): only devices with an entity of their domains (`entity`), only devices
 * of their integrations (`filter`); several filters of one kind mean "or", none means any device.
 */
export function selectorForThing(thing: ThingFound, deviceClass?: string | null): Selector {
  if (thing.kind === "device") {
    const options: Raw = {};
    if (thing.integrations?.length)
      options.filter = thing.integrations.map((integration) => ({ integration }));
    if (thing.entityDomains?.length)
      options.entity = thing.entityDomains.map((domain) => ({ domain }));
    return { kind: "device", options };
  }
  if (thing.kind === "entity") {
    const ids = (Array.isArray(thing.value) ? thing.value : [thing.value]) as string[];
    const domains = [...new Set(ids.map((id) => id.split(".")[0] ?? ""))];
    const filter: Raw = { domain: domains.length === 1 ? domains[0] : domains };
    if (deviceClass) filter.device_class = deviceClass;
    return {
      kind: "entity",
      options: { filter: [filter], ...(Array.isArray(thing.value) ? { multiple: true } : {}) },
    };
  }
  return { kind: thing.kind, options: {} };
}

/**
 * Makes every thing of the flow a required ingredient (scene B: a device is an ingredient, unless
 * its block names an entity; by registry ID both stay fixed (`isPinnedDeviceBlock`), by entity ID
 * the device stays fixed and the entity is the ingredient (`isDeviceBesideEntityBlock`)). `nameOf`
 * gives the shown name; keys follow from it, never a word Jinja keeps (`filter_2`, review 16.12.,
 * 14). Answers the recipe and the values the automation had, by key, for its round trip.
 */
export function withThingsAsIngredients({
  recipe,
  nameOf,
  deviceClassOf,
}: {
  recipe: Recipe;
  nameOf: (thing: ThingFound) => string;
  deviceClassOf?: (entityId: string) => string | null;
}): { recipe: Recipe; values: Raw; skipped: ThingFound[] } {
  let current = recipe;
  const values: Raw = {};
  const skipped: ThingFound[] = [];

  for (const thing of thingsIn(recipe.flow)) {
    const name = nameOf(thing);
    const taken = current.ingredients.map((ingredient) => ingredient.key);
    let key = keyFromName(name, taken);
    if (thing.formulaPaths.length > 0 && !isJinjaName(key))
      key = keyFromName(name, [...taken, key]);
    const single = typeof thing.value === "string" ? thing.value : null;
    const change = makeIngredient(current, {
      key,
      name,
      selector: selectorForThing(thing, single && deviceClassOf ? deviceClassOf(single) : null),
      role: INGREDIENT_ROLE.required,
      paths: thing.paths,
      formulaPaths: thing.formulaPaths,
      value: thing.value,
    });
    if (!change.isOk) {
      skipped.push(thing);
      continue;
    }
    current = change.recipe;
    values[key] = change.value ?? thing.value;
  }
  return { recipe: current, values, skipped };
}

/** The empty recipe of a new blueprint. */
export function emptyRecipe(domain: BlueprintDomain = BLUEPRINT_DOMAIN.automation): Recipe {
  const flow: Raw =
    domain === BLUEPRINT_DOMAIN.script
      ? { sequence: [] }
      : { triggers: [], conditions: [], actions: [] };
  return {
    formatVersion: RECIPE_FORMAT_VERSION,
    domain,
    name: "",
    description: "",
    author: "",
    sourceUrl: "",
    minVersion: "",
    ingredients: [],
    sections: [],
    flow,
  };
}
