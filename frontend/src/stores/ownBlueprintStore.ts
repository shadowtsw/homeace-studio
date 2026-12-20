import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { BlueprintDomain, Selector } from "@/core/blueprints/import/blueprintFormat";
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
  type IngredientMove,
  type PlaceMode,
} from "@/core/blueprints/recipe/ownEdit";
import {
  INGREDIENT_ROLE,
  recipeFromAutomation,
  withThingsAsIngredients,
  type Ingredient,
  type Recipe,
} from "@/core/blueprints/recipe/recipe";
import type { Raw } from "@/core/blueprints/import/tree";
import { useThingNaming } from "@/composables/blueprints/useThingNaming";
import { fetchFlow } from "@/services/editorService";
import {
  adoptBlueprint,
  createOwnBlueprint,
  planOwnVersion,
  saveOwnBlueprint,
  type AdoptResult,
  type BlueprintRef,
} from "@/services/blueprintsService";
import type { UpdatePlan } from "@/types/ownPlan";
import { FLOW_MODES, type ConfigPath, type FlowChange } from "@/types/editor";
import { blueprintKey } from "@/utils/blueprints/blueprintList";
import { modeOf } from "@/utils/blueprints/ownChanges";
import { markedFlow, markOf, targetKeysOf, unmarkedFlow } from "@/utils/blueprints/recipeFlow";
import { FLOW_OP, opOf, type FlowOp } from "@/utils/blueprints/flowOps";
import { followPlaces, followSet, isMissingIn } from "@/utils/blueprints/followPlaces";
import { forSaving } from "@/utils/blueprints/forSaving";
import { ownFlowId } from "@/utils/blueprints/ownFlowId";
import * as placeIds from "@/utils/blueprints/placeTriggerIds";
import { reopenPaths } from "@/utils/blueprints/reopenPlace";
import * as settle from "@/utils/blueprints/ownSettle";
import { slotValues } from "@/utils/blueprints/slotValues";
import * as ownValue from "@/utils/blueprints/ownValueAt";
import { valueWhenFixed, type FixedPlace } from "@/utils/blueprints/ownPlaces";
import { dropFrom } from "@/utils/drafts";
import { parsePath } from "@/utils/flow/configPath";
import { applyFlowChange } from "@/utils/flow/flowChanges";
import { plainCopy } from "@/utils/plainCopy";
import { i18n } from "@/i18n";

import { useBlueprintsStore } from "./blueprintsStore";
import { useFlowUndoStore } from "./flowUndoStore";
import { useMessagesStore } from "./messagesStore";
import { useToastStore } from "./toastStore";
import { useSettingsStore } from "./settingsStore";

/** The longest change text the backend keeps with a version. */
const NOTE_MAX_LENGTH = 500;

/** An ingredient made fixed: brought back with its key, name and words when a place opens again. */
type Fixed = { ingredient: Ingredient; paths: string[] };

/**
 * A draft of an own blueprint (0.17 scenes B, E, E2), or of a new one made from an automation. The
 * draft is the recipe; the page shows it as card and flow, and saving sends it as it is.
 */
/** The fields of the card "Identität" (0.17, sharing question A). */
export type IdentityField = "name" | "description" | "author" | "sourceUrl";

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
  /** How many of `ops` are in `base` already: changed on while it was saved (`openOps`). */
  savedOps?: number;
  /** Being saved right now. */
  sending?: settle.OwnSending;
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
  /** Where each value of the flow stood in `originFlow`; follows the steps (counter-review G14). */
  origins: Record<string, string>;
  /** Trigger IDs renamed since (Session 108, finding 4): its own steps still ask for the old ones. */
  idRenames: placeIds.TriggerIdRename[];
  /**
   * The automation's value per key, the only source for switching over: things, opened fixed values
   * as the automation has them, places for own steps with its steps (0.17-Fund 15).
   */
  thingValues: Raw;
  /** Things that stay fixed everywhere: a formula names them so they cannot be replaced (review, 14). */
  skipped: string[];
  /** Saved: where; the page then offers to switch the automation onto it. */
  savedAs: BlueprintRef | null;
  isAdopted: boolean;
};

export const useOwnBlueprintStore = defineStore("ownBlueprint", () => {
  const { namingOf } = useThingNaming();
  const settings = useSettingsStore();
  const blueprints = useBlueprintsStore();
  const toasts = useToastStore();
  const messages = useMessagesStore();
  const flowUndo = useFlowUndoStore();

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

  /** The draft of an own blueprint, the first time from its saved recipe and `fileHash` as read. */
  function draftFor(target: BlueprintRef, saved: Recipe, fileHash: string | null = null): OwnDraft {
    const key = blueprintKey(target);
    const known = drafts.value[key];
    if (known) return known;
    drafts.value = { ...drafts.value, [key]: newDraft(target, saved, fileHash) };
    return drafts.value[key] as OwnDraft;
  }

  /** The draft starts over or is gone: "Rückgängig" in it ends, whatever page is open (0.17.1). */
  const endUndo = (draft: OwnDraft): void => flowUndo.drop(ownFlowId(draft));

  /** Saved, or the blueprint was deleted: its unsaved changes have nowhere to go. */
  function forget(target: BlueprintRef): void {
    const draft = drafts.value[blueprintKey(target)];
    if (!draft) return;
    endUndo(draft);
    drafts.value = dropFrom(drafts.value, blueprintKey(target));
  }

  const isDirty = (draft: OwnDraft | null): boolean => draft !== null && settle.isOwnDirty(draft);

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
      const { nameOf, deviceClassOf } = await namingOf({ flow, plain: plain.flow });
      const made = withThingsAsIngredients({ recipe: plain, nameOf, deviceClassOf });
      const recipe = { ...made.recipe, author: "" };
      dropFresh();
      fresh.value = {
        ...newDraft(null, recipe),
        from: { entityId, name: recipe.name || entityId, domain },
        originFlow: plainCopy(plain.flow),
        origins: ownValue.originsOf(recipe.flow),
        idRenames: [],
        thingValues: made.values,
        skipped: made.skipped.map(nameOf),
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

  /** The page of the new one closes; changes since its last save wait at the blueprint. */
  function dropFresh(): void {
    const draft = fresh.value;
    if (!draft) return;
    endUndo(draft);
    fresh.value = null;
    if (!draft.target || !isDirty(draft)) return;
    drafts.value = { ...drafts.value, [blueprintKey(draft.target)]: settle.keptOwn(draft) };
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
      const { earlier, paths } = reopenPaths(draft, recipe, fixed.path);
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
      // Switching over later: the automation's own value there, by key (review 1, counter-review G14)
      const kept = { key: key ?? "", paths, earlier: earlier?.[0] };
      if (key && fresh.value === draft) ownValue.keepOwnValue(fresh.value, kept);
      draft.recipe = change.recipe;
      return key;
    }

    const ingredient = recipe.ingredients.find((item) => item.key === place.key);
    if (!ingredient) return null;
    if (mode === PLACE_MODE.fixed) {
      const paths = placesOf(recipe, ingredient.key);
      const fallback = plainCopy(draft.fallbacks[ingredient.key]);
      const value = valueWhenFixed({ ingredient, fallback, paths });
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
    if (change.type === "set" && change.path.join(".") === "mode") {
      setRunMode(draft, String(change.value));
      return [];
    }
    const before = keysInUse(draft.recipe);
    const apply = (recipe: Recipe) => {
      const config = applyFlowChange({ config: markedFlow(recipe), change: plainCopy(change) });
      const changed = { ...recipe, flow: unmarkedFlow(config, targetKeysOf(recipe)) };
      const cleaned = dropUnused(changed, before);
      return { recipe: cleaned.recipe, out: cleaned.dropped };
    };
    draft.ops = [...draft.ops, opOf(change)];
    // A missing fixed value stays on its step when steps move (review 16.12., 2); a set moves none
    if (change.type !== "set") return followPlaces(draft, apply) ?? [];
    const { recipe: was } = draft;
    const done = apply(plainCopy(draft.recipe));
    const path = change.path.join(".");
    // A value in a new form keeps its step's place in the automation (G14 review, H1)
    if (fresh.value === draft)
      ownValue.keepPlaceOnSet(fresh.value, { path, flow: done.recipe.flow });
    draft.recipe = done.recipe;
    followSet(draft, { path, value: change.value });
    placeIds.followTriggerId(draft, { was, change });
    return done.out;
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

  /**
   * "Zum Platz für eigene Schritte machen" (`count` steps from `from`) and "+ Aktion → Platz für
   * eigene Schritte" (`count` 0), 0.17-Fund 15. Answers the place's key and the ingredients that left
   * with the steps; null when it could not be made.
   */
  function makeSlotAt(
    draft: OwnDraft,
    wanted: { listPath: ConfigPath; from: number; count: number; name: string; keepSteps: boolean },
  ): { key: string; dropped: Ingredient[] } | null {
    // A missing fixed value would be saved empty in the default (counter-review G2)
    if (wanted.keepSteps && isMissingIn(draft.missing, wanted)) return null;
    const before = keysInUse(draft.recipe);
    // Switching the automation over later: the place gets the steps it had, with its values (G14)
    const values = fresh.value === draft ? ownValue.adoptValuesOf(fresh.value) : null;
    const own = fresh.value === draft ? ownValue.ownStepsAt(fresh.value, wanted) : null;
    const made = followPlaces(draft, (recipe, restore) => {
      const slot = makeSlot(recipe, { ...wanted, listPath: wanted.listPath.join(".") });
      if (!slot.isOk) return null;
      const { recipe: kept, dropped } = dropUnused(slot.recipe, before);
      return { recipe: kept, out: { key: slot.key, steps: restore(slot.steps), dropped } };
    });
    if (made === null) return null;
    draft.ops = [...draft.ops, FLOW_OP.slot];
    const steps = own ?? made.steps;
    const filled = values && steps.length > 0 ? slotValues({ ...made, steps, values }) : null;
    if (fresh.value === draft && filled !== null) {
      fresh.value.thingValues = { ...fresh.value.thingValues, [made.key]: filled };
    }
    return { key: made.key, dropped: made.dropped };
  }

  /**
   * "Wieder zu festen Schritten machen" (0.17-Fund 15): the place at `index` gives way to the steps
   * of its default. Answers its key and those steps; null when it is no place.
   */
  function unmakeSlotAt(
    draft: OwnDraft,
    { listPath, index }: { listPath: ConfigPath; index: number },
  ): { key: string; steps: unknown[] } | null {
    const before = keysInUse(draft.recipe);
    const change = followPlaces(draft, (recipe, restore) => {
      const back = unmakeSlot(recipe, { listPath: listPath.join("."), index });
      if (!back.isOk) return null;
      const out = { key: back.key, steps: restore(back.steps) };
      return { recipe: dropUnused(back.recipe, before).recipe, out };
    });
    if (change === null) return null;
    draft.ops = [...draft.ops, FLOW_OP.unslot];
    if (fresh.value === draft) {
      const { [change.key]: _gone, ...rest } = fresh.value.thingValues;
      fresh.value.thingValues = rest;
    }
    return { key: change.key, steps: change.steps };
  }

  /** "Welche Zutat?": a place of a step takes an ingredient of the recipe. */
  function useIngredientAt(draft: OwnDraft, { path, key }: { path: string; key: string }): void {
    const parts = parsePath(path);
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
    // Switching over later: the automation's value at that place (counter-review G1, G14)
    if (fresh.value === draft)
      ownValue.keepOwnThing(fresh.value, { key: made.key, path, selector });
    useIngredientAt(draft, { path, key: made.key });
    return made.key;
  }

  /** "Verwerfen": the work so far goes, the draft holds `recipe` (the saved version). */
  function discard(draft: OwnDraft, recipe = draft.base): void {
    endUndo(draft);
    draft.recipe = plainCopy(recipe);
    draft.was = {};
    draft.fallbacks = {};
    draft.missing = [];
    draft.ops = [];
    delete draft.savedOps;
    delete draft.sending;
    delete draft.restoredFrom;
    // A new one changed on while it was saved: without those changes it is the saved one
    if (fresh.value === draft) fresh.value.savedAs = draft.target;
  }

  /** "Version N zurückholen": the draft takes that version's content; saving makes it the next. */
  function restoreInto(
    draft: OwnDraft,
    { recipe, number }: { recipe: Recipe; number: number },
  ): void {
    discard(draft, recipe);
    draft.restoredFrom = number;
  }

  // ---- Saving ----

  /** What saving `draft` with `note` would do (`planOwnVersion`); null for a new blueprint. */
  async function plan(draft: OwnDraft, text: string, ask = false): Promise<UpdatePlan | null> {
    const note = text.slice(0, NOTE_MAX_LENGTH);
    return draft.target && planOwnVersion(draft.target, forSaving(draft.recipe), note, ask);
  }

  /**
   * Saves the draft: a new one (`POST /own`) or the next version (`PUT /own`). `stayOn`: automations
   * that keep the version so far; `note`: what changed, kept with the version. What is changed while
   * it is being saved stays, as changes against the version saved now: an own blueprint's draft goes
   * on, the page of a new one stays open and saves the next version (0.17.1, review finding 2).
   */
  async function save(
    draft: OwnDraft,
    {
      stayOn = [] as string[],
      note = "",
      allowDrop = [] as number[],
      allowUnreadable = false,
    } = {},
  ): Promise<void> {
    // The stored form of the source (http(s), no user, query or fragment), named under the field
    draft.recipe = forSaving(draft.recipe);
    const undo = flowUndo.send(ownFlowId(draft));
    isSaving.value = true;
    const recipe = settle.sendOwn(draft);
    let { target } = draft;
    // The page of a new one may close meanwhile: what it left waits at the blueprint (`dropFresh`)
    const live = (): OwnDraft =>
      (fresh.value !== draft && target && drafts.value[blueprintKey(target)]) || draft;
    let fileHash: string | null;
    try {
      if (target) {
        ({ fileHash } = await saveOwnBlueprint({
          target,
          recipe,
          note: note.slice(0, NOTE_MAX_LENGTH),
          stayOn,
          allowDrop,
          allowUnreadable,
          language: settings.locale,
        }));
      } else {
        // Version 1 says where it came from ("aus deiner Automation „Bad oben“ gemacht")
        const made =
          fresh.value === draft
            ? i18n.global.t("blueprints.versions.madeFrom", { name: fresh.value.from.name })
            : note;
        const row = await createOwnBlueprint({
          recipe,
          note: made.slice(0, NOTE_MAX_LENGTH),
          fromEntityId: fresh.value === draft ? fresh.value.from.entityId : undefined,
        });
        target = { domain: row.domain, path: row.path };
        fileHash = row.fileHash;
      }
      undo.saved();
      // Read first: when the draft goes, the page starts the next one from this version
      await blueprints.read(target, { force: true });
      await blueprints.load();
      const read = blueprints.readOf(target);
      // The save's own answer: reading may fail, or find what someone else wrote since
      if (read?.status === "ok") fileHash ??= read.view.fileHash ?? null;
      const isChangedOn = settle.settleOwn(live(), { recipe, fileHash });
      if (fresh.value === draft) {
        draft.target = target;
        // Saved only once the list is read: "Umstellen" then appears free at once instead of standing
        // there locked while saving ends, where a click did nothing and said nothing (Session 50)
        if (!isChangedOn) fresh.value.savedAs = target;
      } else if (!isChangedOn) forget(target);
    } catch (error) {
      undo.failed();
      delete live().sending;
      throw error;
    } finally {
      isSaving.value = false;
    }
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
        values: ownValue.adoptValuesOf(current),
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
    adoptValues: ownValue.adoptValuesOf,
  };
});
