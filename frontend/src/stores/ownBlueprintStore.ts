import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { BlueprintDomain, Selector } from "@/core/blueprints/blueprintFormat";
import {
  dropUnused,
  editIngredient,
  fixPlace,
  keysInUse,
  newThingIngredient,
  openPlace,
  PLACE_MODE,
  placesOf,
  setRole,
  type PlaceMode,
} from "@/core/blueprints/ownEdit";
import {
  INGREDIENT_ROLE,
  recipeFromAutomation,
  withThingsAsIngredients,
  type Ingredient,
  type Recipe,
  type ThingFound,
} from "@/core/blueprints/recipe";
import { copyTree, valueAt, type Raw } from "@/core/blueprints/tree";
import { fetchFlow } from "@/services/editorService";
import {
  adoptBlueprint,
  createOwnBlueprint,
  saveOwnBlueprint,
  type AdoptResult,
  type BlueprintRef,
} from "@/services/blueprintsService";
import type { FlowChange } from "@/types/editor";
import { blueprintKey } from "@/utils/blueprints/blueprintList";
import { markedFlow, markOf, unmarkedFlow } from "@/utils/blueprints/recipeFlow";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
import { applyFlowChange } from "@/utils/flow/flowChanges";
import { i18n } from "@/i18n";

import { useBlueprintsStore } from "./blueprintsStore";
import { useLookupsStore } from "./lookupsStore";
import { useMessagesStore } from "./messagesStore";
import { useToastStore } from "./toastStore";
import { useSettingsStore } from "./settingsStore";

/** What happened to the flow, for the save line ("Schritt gelöscht", "Schritt verschoben"). */
export const FLOW_OP = {
  added: "added",
  moved: "moved",
  duplicated: "duplicated",
  toggled: "toggled",
  removed: "removed",
  value: "value",
} as const;
export type FlowOp = (typeof FLOW_OP)[keyof typeof FLOW_OP];

/** An ingredient made fixed: brought back with its key, name and words when a place opens again. */
type Fixed = { ingredient: Ingredient; paths: string[] };

/**
 * A draft of an own blueprint (0.17 scenes B, E, E2), or of a new one made from an automation. The
 * draft is the recipe; the page shows it as card and flow, and saving sends it as it is.
 */
export type OwnDraft = {
  /** The blueprint in HA; null while a new one is not saved yet. */
  target: BlueprintRef | null;
  /** As saved (or as made from the automation); the draft is dirty when it differs. */
  base: Recipe;
  recipe: Recipe;
  was: Record<string, Fixed>;
  /** Values of required ones, so they come back as default when made optional again. */
  fallbacks: Record<string, unknown>;
  /** Fixed values that still need one (a required ingredient without value made fixed). */
  missing: string[];
  ops: FlowOp[];
};

/** "Blueprint daraus machen": the draft and the automation it came from. */
export type FreshDraft = OwnDraft & {
  from: { entityId: string; name: string; domain: BlueprintDomain };
  /** The automation's flow as it was, for its values when it switches onto the blueprint. */
  originFlow: Raw;
  /** Values of things that sit only in formulas (no path holds them). */
  thingValues: Raw;
  /** Saved: where; the page then offers to switch the automation onto it. */
  savedAs: BlueprintRef | null;
  isAdopted: boolean;
};

export const useOwnBlueprintStore = defineStore("ownBlueprint", () => {
  const lookups = useLookupsStore();
  const settings = useSettingsStore();
  const blueprints = useBlueprintsStore();
  const toasts = useToastStore();
  const messages = useMessagesStore();

  /** Drafts of own blueprints by `blueprintKey`; they stay while switching, like flows. */
  const drafts = ref<Record<string, OwnDraft>>({});
  /** A new blueprint from an automation; shown in place of the detail until saved or dropped. */
  const fresh = ref<FreshDraft | null>(null);
  const isSaving = ref(false);
  const isStarting = ref(false);

  function newDraft(target: BlueprintRef | null, recipe: Recipe): OwnDraft {
    return {
      target,
      base: copyTree(recipe),
      recipe: copyTree(recipe),
      was: {},
      fallbacks: {},
      missing: [],
      ops: [],
    };
  }

  /** The draft of an own blueprint, made from its saved recipe the first time. */
  function draftFor(target: BlueprintRef, saved: Recipe): OwnDraft {
    const key = blueprintKey(target);
    const known = drafts.value[key];
    if (known) return known;
    drafts.value = { ...drafts.value, [key]: newDraft(target, saved) };
    return drafts.value[key] as OwnDraft;
  }

  function isDirty(draft: OwnDraft | null): boolean {
    if (!draft) return false;
    return JSON.stringify(draft.recipe) !== JSON.stringify(draft.base) || draft.ops.length > 0;
  }

  const dirtyKeys = computed(
    () => new Set(Object.keys(drafts.value).filter((key) => isDirty(drafts.value[key] ?? null))),
  );

  // ---- "Blueprint daraus machen" ----

  /** A thing's name for its ingredient: the entity's name, else the kind. */
  function thingName(thing: ThingFound, names: Record<string, string>): string {
    const first = Array.isArray(thing.value) ? thing.value[0] : thing.value;
    if (typeof first === "string" && names[first]) return names[first];
    if (thing.kind === "target" && first && typeof first === "object") {
      const ids = Object.values(first as Raw).flat();
      const named = ids.find((id) => typeof id === "string" && names[id]);
      if (typeof named === "string") return names[named] ?? named;
    }
    return typeof first === "string" ? first : thing.kind;
  }

  /** Opens the page with a new blueprint from an automation or script: things required, rest fixed. */
  async function startFromEntry(entityId: string): Promise<void> {
    isStarting.value = true;
    try {
      const flow = await fetchFlow(entityId);
      // Made from a blueprint already: nothing of its own to make one from
      if (flow.blueprint) throw new Error("flow uses a blueprint");
      const domain: BlueprintDomain = flow.kind === "script" ? "script" : "automation";
      const plain = recipeFromAutomation({ config: flow.config, domain });
      const names = { ...lookups.entityNames, ...flow.entityNames };
      const deviceClass = new Map(
        lookups.entities.map((item) => [item.entityId, item.deviceClass]),
      );
      const made = withThingsAsIngredients({
        recipe: plain,
        nameOf: (thing) => thingName(thing, names),
        deviceClassOf: (id) => deviceClass.get(id) ?? null,
      });
      const recipe = { ...made.recipe, author: "" };
      fresh.value = {
        ...newDraft(null, recipe),
        from: { entityId, name: recipe.name || entityId, domain },
        originFlow: copyTree(plain.flow),
        thingValues: made.values,
        savedAs: null,
        isAdopted: false,
      };
    } catch (error) {
      // The page stays where it is; the toast says why
      toasts.show({
        text: messages.textFor({ error, fallback: i18n.global.t("blueprints.own.makeFailed") }),
        tone: "error",
      });
    } finally {
      isStarting.value = false;
    }
  }

  function dropFresh(): void {
    fresh.value = null;
  }

  // ---- Changing a draft ----

  /** One place: an ingredient by key, or a fixed value of the flow. */
  type PlaceRef = { key: string } | { fixed: FixedPlace };

  /**
   * Fest / Optional / Pflicht for a place. Answers the ingredient's key when a fixed value became
   * one (the page marks it and puts the cursor into its name), else null.
   */
  function setMode(draft: OwnDraft, place: PlaceRef, mode: PlaceMode): string | null {
    if ("fixed" in place) {
      if (mode === PLACE_MODE.fixed) return null;
      const { fixed } = place;
      const earlier = Object.entries(draft.was).find(([, item]) => item.paths.includes(fixed.path));
      const paths = earlier
        ? earlier[1].paths.filter((path) => valueAt(draft.recipe.flow, path) !== undefined)
        : [fixed.path];
      const change = openPlace(draft.recipe, {
        paths,
        name: earlier?.[1].ingredient.name ?? fixed.title,
        description: earlier?.[1].ingredient.description,
        key: earlier?.[0],
        selector: earlier?.[1].ingredient.selector ?? fixed.selector,
        mode,
      });
      if (!change.isOk) return null;
      const key = change.recipe.ingredients.at(-1)?.key ?? null;
      if (earlier) {
        const { [earlier[0]]: _gone, ...rest } = draft.was;
        draft.was = rest;
      }
      draft.missing = draft.missing.filter((path) => !paths.includes(path));
      if (key && mode === PLACE_MODE.required) draft.fallbacks[key] = change.value;
      draft.recipe = change.recipe;
      return key;
    }

    const ingredient = draft.recipe.ingredients.find((item) => item.key === place.key);
    if (!ingredient) return null;
    if (mode === PLACE_MODE.fixed) {
      const paths = placesOf(draft.recipe, ingredient.key);
      const value =
        ingredient.role === INGREDIENT_ROLE.optional
          ? ingredient.default
          : draft.fallbacks[ingredient.key];
      const change = fixPlace(draft.recipe, { key: ingredient.key, value: value ?? null });
      if (!change.isOk) return null;
      draft.was = { ...draft.was, [ingredient.key]: { ingredient: copyTree(ingredient), paths } };
      if (value === undefined || value === null || value === "") {
        draft.missing = [...new Set([...draft.missing, ...paths])];
      }
      draft.recipe = change.recipe;
      return null;
    }
    const role = mode === PLACE_MODE.required ? INGREDIENT_ROLE.required : INGREDIENT_ROLE.optional;
    if (role === ingredient.role) return null;
    if (role === INGREDIENT_ROLE.required && ingredient.default !== undefined) {
      draft.fallbacks[ingredient.key] = ingredient.default;
    }
    draft.recipe = setRole(draft.recipe, {
      key: ingredient.key,
      role,
      fallback: draft.fallbacks[ingredient.key],
    });
    return null;
  }

  function editWords(
    draft: OwnDraft,
    { key, name, description }: { key: string; name?: string; description?: string },
  ): void {
    draft.recipe = editIngredient(draft.recipe, { key, name, description });
  }

  function setDefault(draft: OwnDraft, key: string, value: unknown): void {
    draft.recipe = editIngredient(draft.recipe, { key, defaultValue: value ?? null });
  }

  /**
   * One change of the app's flow editor (scene E2), on the flow with markers; ingredients whose last
   * place went leave the recipe. Answers those that left.
   */
  function changeFlow(draft: OwnDraft, change: FlowChange): Ingredient[] {
    const before = keysInUse(draft.recipe);
    const config = applyFlowChange({ config: markedFlow(draft.recipe), change });
    const changed = { ...draft.recipe, flow: unmarkedFlow(config) };
    const { recipe, dropped } = dropUnused(changed, before);
    draft.recipe = recipe;
    if (change.type === "set") {
      const path = change.path.join(".");
      if (change.value !== undefined && change.value !== null && change.value !== "") {
        draft.missing = draft.missing.filter((item) => item !== path);
      }
    } else {
      draft.missing = [];
    }
    draft.ops = [...draft.ops, opOf(change)];
    return dropped;
  }

  function opOf(change: FlowChange): FlowOp {
    switch (change.type) {
      case "insert":
        return FLOW_OP.added;
      case "move":
        return FLOW_OP.moved;
      case "duplicate":
        return FLOW_OP.duplicated;
      case "toggle":
        return FLOW_OP.toggled;
      case "remove":
        return FLOW_OP.removed;
      default:
        return FLOW_OP.value;
    }
  }

  /** "Welche Zutat?": a place of a step takes an ingredient of the recipe. */
  function useIngredientAt(draft: OwnDraft, { path, key }: { path: string; key: string }): void {
    const parts = splitPath(path);
    // An entity of a target: the whole target becomes the input, as blueprints write it
    const targetAt = parts.at(-2) === "target" ? parts.slice(0, -1) : null;
    const config = markedFlow(draft.recipe);
    const changed = applyFlowChange({
      config,
      change: targetAt
        ? { type: "set", path: targetAt, value: markOf(key, { isTarget: true }) }
        : { type: "set", path: parts, value: markOf(key) },
    });
    // The marker text stands for the input until the flow is taken back
    draft.recipe = { ...draft.recipe, flow: unmarkedFlow(changed) };
  }

  /** "Neue Zutat": a new required ingredient for the thing a step needs, at that place. */
  function newIngredientAt(
    draft: OwnDraft,
    { path, name, selector }: { path: string; name: string; selector: Selector },
  ): string {
    const made = newThingIngredient(draft.recipe, { name, selector });
    draft.recipe = made.recipe;
    useIngredientAt(draft, { path, key: made.key });
    return made.key;
  }

  function discard(draft: OwnDraft): void {
    draft.recipe = copyTree(draft.base);
    draft.was = {};
    draft.fallbacks = {};
    draft.missing = [];
    draft.ops = [];
  }

  // ---- Saving ----

  /** A new one: `POST /own`; an existing one: its next version (`PUT /own`). */
  async function save(draft: OwnDraft, { stayOn = [] as string[] } = {}): Promise<void> {
    isSaving.value = true;
    try {
      if (draft.target) {
        await saveOwnBlueprint({
          target: draft.target,
          recipe: draft.recipe,
          stayOn,
          language: settings.locale,
        });
        await blueprints.read(draft.target, { force: true });
        const key = blueprintKey(draft.target);
        const { [key]: _saved, ...rest } = drafts.value;
        drafts.value = rest;
      } else {
        const row = await createOwnBlueprint(draft.recipe);
        draft.base = copyTree(draft.recipe);
        draft.ops = [];
        if (fresh.value === draft) fresh.value.savedAs = { domain: row.domain, path: row.path };
      }
      await blueprints.load();
    } finally {
      isSaving.value = false;
    }
  }

  /** The values the automation had for each ingredient of its new blueprint. */
  function adoptValues(draft: FreshDraft): Raw {
    const values: Raw = { ...draft.thingValues };
    for (const item of draft.recipe.ingredients) {
      const first = placesOf(draft.recipe, item.key)[0];
      const value = first !== undefined ? valueAt(draft.originFlow, first) : undefined;
      if (value !== undefined) values[item.key] = copyTree(value);
    }
    return values;
  }

  /** "Automation auf die Blueprint umstellen". */
  async function adopt({ allowDifferent }: { allowDifferent: boolean }): Promise<AdoptResult> {
    const current = fresh.value;
    if (!current?.savedAs) throw new Error("not saved");
    isSaving.value = true;
    try {
      const result = await adoptBlueprint({
        entityId: current.from.entityId,
        target: current.savedAs,
        values: adoptValues(current),
        allowDifferent,
      });
      current.isAdopted = true;
      await blueprints.load();
      return result;
    } finally {
      isSaving.value = false;
    }
  }

  return {
    drafts,
    fresh,
    isSaving,
    isStarting,
    dirtyKeys,
    draftFor,
    isDirty,
    startFromEntry,
    dropFresh,
    setMode,
    editWords,
    setDefault,
    changeFlow,
    useIngredientAt,
    newIngredientAt,
    discard,
    save,
    adopt,
    adoptValues,
  };
});

function splitPath(path: string): (string | number)[] {
  return path.split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part));
}
