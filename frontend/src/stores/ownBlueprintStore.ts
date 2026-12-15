import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { FIELD_KIND, type BlueprintDomain, type Selector } from "@/core/blueprints/import/blueprintFormat";
import { ownSourceUrl } from "@/core/blueprints/recipe/identity";
import {
  dropUnused,
  editIngredient,
  fixPlace,
  keysInUse,
  makeSlot,
  moveIngredient,
  newThingIngredient,
  openPlace,
  PLACE_MODE,
  placesOf,
  setRole,
  unmakeSlot,
  withValues,
  type IngredientMove,
  type PlaceMode,
} from "@/core/blueprints/recipe/ownEdit";
import {
  INGREDIENT_ROLE,
  recipeFromAutomation,
  thingsIn,
  withThingsAsIngredients,
  type Ingredient,
  type Recipe,
} from "@/core/blueprints/recipe/recipe";
import { valueAt, type Raw } from "@/core/blueprints/import/tree";
import { fetchFlow } from "@/services/editorService";
import {
  adoptBlueprint,
  createOwnBlueprint,
  fetchDevices,
  planOwnVersion,
  saveOwnBlueprint,
  type AdoptResult,
  type BlueprintRef,
  type UpdatePlan,
} from "@/services/blueprintsService";
import { FLOW_MODES, type ConfigPath, type FlowChange } from "@/types/editor";
import { blueprintKey } from "@/utils/blueprints/blueprintList";
import { thingListKey } from "@/utils/blueprints/ingredientText";
import { modeOf } from "@/utils/blueprints/ownChanges";
import { markedFlow, markOf, targetKeysOf, unmarkedFlow } from "@/utils/blueprints/recipeFlow";
import { thingIdOf, thingName, thingNames } from "@/utils/blueprints/thingNames";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";
import { applyFlowChange } from "@/utils/flow/flowChanges";
import { plainCopy } from "@/utils/plainCopy";
import { i18n } from "@/i18n";

import { useBlueprintsStore } from "./blueprintsStore";
import { useLookupsStore } from "./lookupsStore";
import { useMessagesStore } from "./messagesStore";
import { useToastStore } from "./toastStore";
import { useSettingsStore } from "./settingsStore";

/** The longest change text the backend keeps with a version. */
const NOTE_MAX_LENGTH = 500;

/** What happened to the flow, for the save line ("Schritt gelöscht", "Schritt verschoben"). */
export const FLOW_OP = {
  added: "added",
  moved: "moved",
  duplicated: "duplicated",
  toggled: "toggled",
  removed: "removed",
  value: "value",
  /** Steps became a place for own steps, or a new one was added (0.17-Fund 15). */
  slot: "slot",
  /** A place for own steps became fixed steps again (0.17-Fund 15). */
  unslot: "unslot",
} as const;
export type FlowOp = (typeof FLOW_OP)[keyof typeof FLOW_OP];

/** An ingredient made fixed: brought back with its key, name and words when a place opens again. */
type Fixed = { ingredient: Ingredient; paths: string[] };

/**
 * A draft of an own blueprint (0.17 scenes B, E, E2), or of a new one made from an automation. The
 * draft is the recipe; the page shows it as card and flow, and saving sends it as it is.
 */
/** The fields of the card "Identität" (0.17, sharing question A). */
export type IdentityField = "name" | "description" | "author" | "sourceUrl";

/** The recipe as it is sent: the source link in its stored form (storedSourceUrl). */
function forSaving(recipe: Recipe): Recipe {
  const sourceUrl = ownSourceUrl(recipe.sourceUrl);
  return sourceUrl === null || sourceUrl === recipe.sourceUrl ? recipe : { ...recipe, sourceUrl };
}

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
  /** "Version N zurückholen": the draft holds that version's content (E3 a). */
  restoredFrom?: number;
  /**
   * The hash of the file the draft started from (`BlueprintView.fileHash`): when the file holds
   * another one now (changed outside, or saved in a second tab), saving overwrites that (R36-1/2).
   */
  baseHash: string | null;
};

/** "Blueprint daraus machen": the draft and the automation it came from. */
export type FreshDraft = OwnDraft & {
  from: { entityId: string; name: string; domain: BlueprintDomain };
  /** The automation's flow as it was, for its values when it switches onto the blueprint. */
  originFlow: Raw;
  /**
   * Values of things that sit only in formulas (no path holds them), and of places for own steps
   * made from its steps (0.17-Fund 15): the steps as the automation has them.
   */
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

  function newDraft(
    target: BlueprintRef | null,
    recipe: Recipe,
    baseHash = null as string | null,
  ): OwnDraft {
    return {
      target,
      baseHash,
      base: plainCopy(recipe),
      recipe: plainCopy(recipe),
      was: {},
      fallbacks: {},
      missing: [],
      ops: [],
    };
  }

  /**
   * The draft of an own blueprint, made from its saved recipe the first time; `fileHash`: the
   * file's hash as read with it.
   */
  function draftFor(target: BlueprintRef, saved: Recipe, fileHash: string | null = null): OwnDraft {
    const key = blueprintKey(target);
    const known = drafts.value[key];
    if (known) return known;
    drafts.value = { ...drafts.value, [key]: newDraft(target, saved, fileHash) };
    return drafts.value[key] as OwnDraft;
  }

  /** A deleted blueprint's unsaved changes have nowhere to go: nothing asks about them. */
  function forget(target: BlueprintRef): void {
    const key = blueprintKey(target);
    const { [key]: _gone, ...rest } = drafts.value;
    drafts.value = rest;
  }

  function isDirty(draft: OwnDraft | null): boolean {
    if (!draft) return false;
    return JSON.stringify(draft.recipe) !== JSON.stringify(draft.base) || draft.ops.length > 0;
  }

  const dirtyKeys = computed(
    () => new Set(Object.keys(drafts.value).filter((key) => isDirty(drafts.value[key] ?? null))),
  );

  // ---- "Blueprint daraus machen" ----

  /** Opens the page with a new blueprint from an automation or script: things required, rest fixed. */
  async function startFromEntry(entityId: string): Promise<void> {
    isStarting.value = true;
    try {
      const flow = await fetchFlow(entityId);
      // Made from a blueprint already: nothing of its own to make one from
      if (flow.blueprint) throw new Error("flow uses a blueprint");
      const domain: BlueprintDomain = flow.kind === "script" ? "script" : "automation";
      const plain = recipeFromAutomation({ config: flow.config, domain });
      // Entities, devices and areas by the names HA shows (demo finding 5: a device by its ID)
      const deviceNames = Object.fromEntries(
        Object.entries(flow.deviceNames ?? {}).flatMap(([id, name]) => (name ? [[id, name]] : [])),
      );
      const names: Record<string, string> = {
        ...Object.fromEntries(lookups.areas.map((area) => [area.areaId, area.name])),
        ...lookups.deviceContext.deviceNames,
        ...deviceNames,
        ...lookups.entityNames,
        ...flow.entityNames,
      };
      // Areas tell same names apart (question b); without the device list numbers do
      const devices = await fetchDevices().catch(() => []);
      const deviceArea = new Map(devices.map((device) => [device.deviceId, device.areaName]));
      const entityArea = new Map(lookups.entities.map((item) => [item.entityId, item.areaName]));
      const { t } = i18n.global;
      const named = thingNames({
        things: thingsIn(plain.flow),
        names,
        areaOf: ({ kind, value }) => {
          if (typeof value !== "string") return null;
          if (kind === "device") return deviceArea.get(value) ?? null;
          return kind === "entity" ? (entityArea.get(value) ?? null) : null;
        },
        words: {
          kind: ({ kind, name }) =>
            kind === "device"
              ? t("blueprints.own.sameName.device", { name })
              : t("blueprints.own.sameName.area", { name }),
          area: ({ isDevice, name, area }) =>
            isDevice
              ? t("blueprints.own.sameName.deviceInArea", { name, area })
              : t("blueprints.own.sameName.inArea", { name, area }),
          number: ({ name, number }) => t("blueprints.own.sameName.numbered", { name, number }),
          list: ({ domain, count }) =>
            t(thingListKey({ domain, isCounted: true }), { count }, count),
        },
      });
      const deviceClass = new Map(
        lookups.entities.map((item) => [item.entityId, item.deviceClass]),
      );
      const made = withThingsAsIngredients({
        recipe: plain,
        nameOf: (thing) => named.get(thingIdOf(thing)) ?? thingName({ thing, names }),
        deviceClassOf: (id) => deviceClass.get(id) ?? null,
      });
      const recipe = { ...made.recipe, author: "" };
      fresh.value = {
        ...newDraft(null, recipe),
        from: { entityId, name: recipe.name || entityId, domain },
        originFlow: plainCopy(plain.flow),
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
    const recipe = plainCopy(draft.recipe);
    if ("fixed" in place) {
      if (mode === PLACE_MODE.fixed) return null;
      const { fixed } = place;
      const earlier = Object.entries(draft.was).find(([, item]) => item.paths.includes(fixed.path));
      const paths = earlier
        ? earlier[1].paths.filter((path) => valueAt(recipe.flow, path) !== undefined)
        : [fixed.path];
      const change = openPlace(recipe, {
        paths,
        name: earlier?.[1].ingredient.name ?? fixed.title,
        description: earlier?.[1].ingredient.description,
        key: earlier?.[0],
        selector: plainCopy(earlier?.[1].ingredient.selector ?? fixed.selector),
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

    const ingredient = recipe.ingredients.find((item) => item.key === place.key);
    if (!ingredient) return null;
    if (mode === PLACE_MODE.fixed) {
      const paths = placesOf(recipe, ingredient.key);
      const value =
        ingredient.role === INGREDIENT_ROLE.optional
          ? ingredient.default
          : plainCopy(draft.fallbacks[ingredient.key]);
      const change = fixPlace(recipe, { key: ingredient.key, value: value ?? null });
      if (!change.isOk) return null;
      draft.was = { ...draft.was, [ingredient.key]: { ingredient: plainCopy(ingredient), paths } };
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
    draft.recipe = setRole(recipe, {
      key: ingredient.key,
      role,
      fallback: plainCopy(draft.fallbacks[ingredient.key]),
    });
    return null;
  }

  function editWords(
    draft: OwnDraft,
    { key, name, description }: { key: string; name?: string; description?: string },
  ): void {
    draft.recipe = editIngredient(plainCopy(draft.recipe), { key, name, description });
  }

  /** A field of the card "Identität": the text as typed; the source is stored cut (storedSourceUrl). */
  function editIdentity(draft: OwnDraft, field: IdentityField, value: string): void {
    draft.recipe = { ...draft.recipe, [field]: value };
  }

  /** An ingredient before or after another (0.17.0, Fund 22); the page checks the place first. */
  function moveTile(draft: OwnDraft, move: IngredientMove): void {
    draft.recipe = moveIngredient(plainCopy(draft.recipe), move);
  }

  function setDefault(draft: OwnDraft, key: string, value: unknown): void {
    draft.recipe = editIngredient(plainCopy(draft.recipe), {
      key,
      defaultValue: plainCopy(value) ?? null,
    });
  }

  /**
   * One change of the app's flow editor (scene E2), on the flow with markers; ingredients whose last
   * place went leave the recipe. Answers those that left.
   */
  function changeFlow(draft: OwnDraft, change: FlowChange): Ingredient[] {
    if (change.type === "set" && isModePath(change.path)) {
      setRunMode(draft, String(change.value));
      return [];
    }
    const recipe = plainCopy(draft.recipe);
    const before = keysInUse(recipe);
    const config = applyFlowChange({ config: markedFlow(recipe), change: plainCopy(change) });
    const changed = { ...recipe, flow: unmarkedFlow(config, targetKeysOf(recipe)) };
    const cleaned = dropUnused(changed, before);
    draft.recipe = cleaned.recipe;
    if (change.type === "set") {
      const path = change.path.join(".");
      if (change.value !== undefined && change.value !== null && change.value !== "") {
        draft.missing = draft.missing.filter((item) => item !== path);
      }
    } else {
      draft.missing = [];
    }
    draft.ops = [...draft.ops, opOf(change)];
    return cleaned.dropped;
  }

  /**
   * The row "Wird sie erneut ausgelöst …" (0.17.0 demo finding 2): the mode goes into the file. The
   * save line names it on its own (`ownChanges`), so it is no step op; going back to the saved
   * mode makes the draft the saved one again (no `mode` when the file has none, HA's "single").
   */
  function setRunMode(draft: OwnDraft, mode: string): void {
    // Only the four of the row; anything else never reaches the file
    if (!(FLOW_MODES as readonly string[]).includes(mode)) return;
    const recipe = plainCopy(draft.recipe);
    const saved = draft.base.flow.mode;
    if (mode !== modeOf(draft.base.flow)) recipe.flow.mode = mode;
    else if (saved === undefined) delete recipe.flow.mode;
    else recipe.flow.mode = saved;
    draft.recipe = recipe;
  }

  function opOf(change: FlowChange): FlowOp {
    switch (change.type) {
      case "insert":
        return FLOW_OP.added;
      case "move":
      case "moveTo":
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

  /**
   * "Zum Platz für eigene Schritte machen" (`count` steps from `from`) and "+ Aktion → Platz für
   * eigene Schritte" (`count` 0), 0.17-Fund 15. Answers the place's key and the ingredients that left
   * with the steps; null when it could not be made.
   */
  function makeSlotAt(
    draft: OwnDraft,
    wanted: { listPath: ConfigPath; from: number; count: number; name: string; keepSteps: boolean },
  ): { key: string; dropped: Ingredient[] } | null {
    const recipe = plainCopy(draft.recipe);
    const before = keysInUse(recipe);
    // Switching the automation over later: the place gets the steps it had, with its values
    const values = fresh.value === draft ? adoptValues(fresh.value) : null;
    const made = makeSlot(recipe, { ...wanted, listPath: wanted.listPath.join(".") });
    if (!made.isOk) return null;
    const cleaned = dropUnused(made.recipe, before);
    draft.recipe = cleaned.recipe;
    draft.missing = [];
    draft.ops = [...draft.ops, FLOW_OP.slot];
    const filled = values && made.steps.length > 0 ? withValues(made.steps, values) : null;
    if (fresh.value === draft && filled !== null) {
      fresh.value.thingValues = { ...fresh.value.thingValues, [made.key]: filled };
    }
    return { key: made.key, dropped: cleaned.dropped };
  }

  /**
   * "Wieder zu festen Schritten machen" (0.17-Fund 15): the place at `index` gives way to the steps
   * of its default. Answers its key and those steps; null when it is no place.
   */
  function unmakeSlotAt(
    draft: OwnDraft,
    { listPath, index }: { listPath: ConfigPath; index: number },
  ): { key: string; steps: Raw[] } | null {
    const recipe = plainCopy(draft.recipe);
    const before = keysInUse(recipe);
    const change = unmakeSlot(recipe, { listPath: listPath.join("."), index });
    if (!change.isOk) return null;
    draft.recipe = dropUnused(change.recipe, before).recipe;
    draft.missing = [];
    draft.ops = [...draft.ops, FLOW_OP.unslot];
    if (fresh.value === draft) {
      const { [change.key]: _gone, ...rest } = fresh.value.thingValues;
      fresh.value.thingValues = rest;
    }
    return { key: change.key, steps: change.steps };
  }

  /** "Welche Zutat?": a place of a step takes an ingredient of the recipe. */
  function useIngredientAt(draft: OwnDraft, { path, key }: { path: string; key: string }): void {
    const parts = splitPath(path);
    const recipe = plainCopy(draft.recipe);
    // A target ingredient at an entity of a target takes the whole target, as blueprints write it;
    // an entity ingredient goes in place of the entity (`target: { entity_id: !input … }`)
    const isTarget =
      recipe.ingredients.find((item) => item.key === key)?.selector.kind === "target";
    const targetAt = isTarget && parts.at(-2) === "target" ? parts.slice(0, -1) : null;
    const config = markedFlow(recipe);
    const changed = applyFlowChange({
      config,
      change: targetAt
        ? { type: "set", path: targetAt, value: markOf(key, { isTarget: true }) }
        : { type: "set", path: parts, value: markOf(key) },
    });
    // The marker text stands for the input until the flow is taken back
    draft.recipe = { ...recipe, flow: unmarkedFlow(changed, targetKeysOf(recipe)) };
  }

  /** "Neue Zutat": a new required ingredient for the thing a step needs, at that place. */
  function newIngredientAt(
    draft: OwnDraft,
    { path, name, selector }: { path: string; name: string; selector: Selector },
  ): string {
    const made = newThingIngredient(plainCopy(draft.recipe), {
      name,
      selector: plainCopy(selector),
    });
    draft.recipe = made.recipe;
    useIngredientAt(draft, { path, key: made.key });
    return made.key;
  }

  function discard(draft: OwnDraft): void {
    draft.recipe = plainCopy(draft.base);
    draft.was = {};
    draft.fallbacks = {};
    draft.missing = [];
    draft.ops = [];
    delete draft.restoredFrom;
  }

  /** "Version N zurückholen": the draft takes that version's content; saving makes it the next. */
  function restoreInto(
    draft: OwnDraft,
    { recipe, number }: { recipe: Recipe; number: number },
  ): void {
    draft.recipe = plainCopy(recipe);
    draft.was = {};
    draft.fallbacks = {};
    draft.missing = [];
    draft.ops = [];
    draft.restoredFrom = number;
  }

  // ---- Saving ----

  /**
   * A new one: `POST /own`; an existing one: its next version (`PUT /own`). `stayOn`: automations
   * that keep the version so far; `note`: what changed, kept with the version (tab "Versionen").
   */
  /** What saving `draft` with `note` would do (`planOwnVersion`); null for a new blueprint. */
  async function plan(draft: OwnDraft, note: string): Promise<UpdatePlan | null> {
    if (!draft.target) return null;
    return planOwnVersion(draft.target, forSaving(draft.recipe), note.slice(0, NOTE_MAX_LENGTH));
  }

  async function save(
    draft: OwnDraft,
    { stayOn = [] as string[], note = "", allowDrop = [] as number[] } = {},
  ): Promise<void> {
    // The stored form of the source (http(s), no user, query or fragment), named under the field
    draft.recipe = forSaving(draft.recipe);
    isSaving.value = true;
    let created: BlueprintRef | null = null;
    try {
      if (draft.target) {
        await saveOwnBlueprint({
          target: draft.target,
          recipe: draft.recipe,
          note: note.slice(0, NOTE_MAX_LENGTH),
          stayOn,
          allowDrop,
          language: settings.locale,
        });
        // Read first: when the draft goes, the page starts the next one from this version
        await blueprints.read(draft.target, { force: true });
        const key = blueprintKey(draft.target);
        const { [key]: _saved, ...rest } = drafts.value;
        drafts.value = rest;
      } else {
        // Version 1 says where it came from ("aus deiner Automation „Bad oben“ gemacht")
        const made =
          fresh.value === draft
            ? i18n.global.t("blueprints.versions.madeFrom", { name: fresh.value.from.name })
            : note;
        const row = await createOwnBlueprint({
          recipe: draft.recipe,
          note: made.slice(0, NOTE_MAX_LENGTH),
          fromEntityId: fresh.value === draft ? fresh.value.from.entityId : undefined,
        });
        draft.base = plainCopy(draft.recipe);
        draft.ops = [];
        created = { domain: row.domain, path: row.path };
      }
      await blueprints.load();
      // Saved only once the list is read: "Umstellen" then appears free at once instead of standing
      // there locked while saving ends, where a click did nothing and said nothing (Session 50)
      if (created !== null && fresh.value === draft) fresh.value.savedAs = created;
    } finally {
      isSaving.value = false;
    }
  }

  /** The values the automation had for each ingredient of its new blueprint. */
  function adoptValues(draft: FreshDraft): Raw {
    const things: Raw = plainCopy(draft.thingValues);
    const recipe = plainCopy(draft.recipe);
    const origin = plainCopy(draft.originFlow);
    // Only the ingredients the recipe still has: one that left with its steps sends no value (the
    // backend refuses a value for an ingredient it does not know)
    const values: Raw = {};
    for (const item of recipe.ingredients) {
      if (item.key in things) values[item.key] = things[item.key];
      // A place for own steps took the automation's steps when it was made (thingValues)
      if (item.field === FIELD_KIND.slot) continue;
      const first = placesOf(recipe, item.key)[0];
      const value = first !== undefined ? valueAt(origin, first) : undefined;
      if (value !== undefined) values[item.key] = plainCopy(value);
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
    editIdentity,
    setDefault,
    moveTile,
    changeFlow,
    makeSlotAt,
    unmakeSlotAt,
    useIngredientAt,
    newIngredientAt,
    discard,
    forget,
    restoreInto,
    plan,
    save,
    adopt,
    adoptValues,
  };
});

function isModePath(path: readonly (string | number)[]): boolean {
  return path.length === 1 && path[0] === "mode";
}

function splitPath(path: string): (string | number)[] {
  return path.split(".").map((part) => (/^\d+$/.test(part) ? Number(part) : part));
}
