import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";

import { CATEGORY_FILTER } from "@/constants/entries";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import type { HomeFacts } from "@/core/blueprints/form/formModel";
import { prefillForArea } from "@/core/blueprints/form/prefill";
import { hiddenIngredients, INGREDIENT_ROLE, type Recipe } from "@/core/blueprints/recipe/recipe";
import {
  createBlueprintFlow,
  fetchDevices,
  type BlueprintRef,
  type CreatedBlueprintFlow,
  type DeviceOption,
} from "@/services/blueprintsService";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { scopeOf, slotSectionOf } from "@/utils/blueprints/fillCandidates";
import { isEmptyValue, type Raw } from "@/core/blueprints/import/tree";
import { withoutEmptyValues } from "@/core/blueprints/import/visibility";
import { homeFactsOf, isPickable } from "@/utils/blueprints/fillValues";
import { helperUseOf } from "@/utils/blueprints/helperValues";

/** A value typed as YAML: `checking` until the backend answered, then taken or refused. */
export type YamlText = {
  text: string;
  state: "checking" | "ok" | "refused";
  /** Why it was refused, in words. */
  problem?: string;
};

/** A new automation or script from a blueprint while it is filled in (0.17 scene A3). */
export type BlueprintFill = {
  target: BlueprintRef;
  recipe: Recipe;
  /** The blueprint's name, for the kicker and the way back. */
  blueprintName: string;
  name: string;
  /** "mdi:…"; empty keeps the default icon of the kind. */
  icon: string;
  categoryPath: string;
  areaId: string | null;
  labelIds: string[];
  /** Automations: on right after creating ("Gleich einschalten"); scripts have no on/off. */
  isOn: boolean;
  values: Raw;
  /** Values HomeAce suggested (exactly one thing fits); the tile says so until it is changed. */
  suggested: string[];
  /** The ingredient the list column shows candidates for. */
  marked: string | null;
};

/**
 * What the list column works on: the form being filled in (A3), or the values of a finished entry
 * (A4). Its getters stay reactive when the page hands in a `reactive` object.
 */
export type FillSession = {
  recipe: Recipe;
  values: Raw;
  marked: string | null;
  setValue: (key: string, value: unknown) => void;
  mark: (key: string | null) => void;
  /** A finished entry: the list column has a way back to its entries. */
  isEntry: boolean;
  /** A finished entry: its own ID. It cannot be a step of its own place (0.17.0, Fund 21, A4). */
  entityId?: string;
};

/**
 * Filling in a blueprint (scene A3): one at a time, in the list and detail columns until it is
 * created or dropped. The home (entities, devices, areas) checks the values and suggests things.
 */
export const useBlueprintFillStore = defineStore("blueprintFill", () => {
  const lookups = useLookupsStore();

  const fill = ref<BlueprintFill | null>(null);
  const devices = ref<DeviceOption[]>([]);
  const hasDevices = ref(false);
  const isCreating = ref(false);
  /** The values of the open finished entry (A4), handed in by its flow tab. */
  const entrySession = shallowRef<FillSession | null>(null);
  /**
   * Values typed as YAML (0.17 point 6), by ingredient key: the text as typed and whether the
   * backend took it. Saving waits while one is being read or was refused.
   */
  const yamlTexts = ref<Record<string, YamlText>>({});
  /** Name, place and values as they were opened, to ask before dropping typed work. */
  let opened = "";
  /**
   * Where the navigation pointed before the filling put it on "Alle" (`showEverything`); dropping
   * the filling goes back there. Null once created (the page opens the new entry in its folder).
   */
  const navigationBefore = ref<string | null>(null);

  const home = computed<HomeFacts>(() =>
    homeFactsOf({
      entities: lookups.entities,
      devices: devices.value,
      areaIds: lookups.areas.map((area) => area.areaId),
    }),
  );

  const snapshot = (current: BlueprintFill): string =>
    JSON.stringify([
      current.name,
      current.icon,
      current.categoryPath,
      current.areaId,
      withoutEmptyValues(current.values),
    ]);

  /** Something was typed or picked since it opened. */
  const isDirty = computed(() => (fill.value ? snapshot(fill.value) !== opened : false));

  async function loadDevices(): Promise<void> {
    if (hasDevices.value) return;
    try {
      devices.value = await fetchDevices();
      hasDevices.value = true;
    } catch (error) {
      // Without devices a device field offers nothing; entities still work.
      console.error("Loading the devices failed", error);
    }
  }

  /** "Verwenden": opens the form, with suggestions for the area (the folder's, if it has one). */
  async function start({
    target,
    recipe,
    blueprintName,
    categoryPath,
    areaId,
  }: {
    target: BlueprintRef;
    recipe: Recipe;
    blueprintName: string;
    categoryPath: string | null;
    areaId: string | null;
  }): Promise<void> {
    navigationBefore.value = null;
    await loadDevices();
    const prefill = prefillForArea({ ingredients: recipe.ingredients, home: home.value, areaId });
    const folderName = categoryPath?.split("/").pop() ?? "";
    const hidden = hiddenIngredients({ recipe, values: prefill.values });
    const firstOpen = recipe.ingredients.find(
      (item) =>
        item.role === INGREDIENT_ROLE.required &&
        !hidden.has(item.key) &&
        isEmptyValue(prefill.values[item.key] ?? null),
    );

    fill.value = {
      target,
      recipe,
      blueprintName,
      name: folderName ? `${blueprintName} ${folderName}` : blueprintName,
      icon: "",
      categoryPath: categoryPath ?? "",
      areaId,
      labelIds: [],
      isOn: true,
      values: prefill.values,
      suggested: prefill.suggested,
      marked: firstOpen?.key ?? null,
    };
    yamlTexts.value = {};
    opened = snapshot(fill.value);
  }

  /** A YAML text as typed and how far it got; null forgets it (the value shows as YAML again). */
  function setYamlText(key: string, next: YamlText | null): void {
    const texts = { ...yamlTexts.value };
    if (next) texts[key] = next;
    else delete texts[key];
    yamlTexts.value = texts;
  }

  /** Drops every typed YAML text (the values were discarded). */
  function forgetYamlTexts(): void {
    yamlTexts.value = {};
  }

  /** Keys whose YAML is still being read or was refused: saving waits for them. */
  const yamlOpen = computed(() =>
    Object.entries(yamlTexts.value)
      .filter(([, text]) => text.state !== "ok")
      .map(([key]) => key),
  );

  /** A value of an ingredient; undefined takes it away (HA uses the default then). */
  function setValue(key: string, value: unknown): void {
    const current = fill.value;
    if (!current) return;
    const values = { ...current.values };
    if (value === undefined) delete values[key];
    else values[key] = value;
    current.values = values;
    current.suggested = current.suggested.filter((item) => item !== key);
  }

  /** Another area: the suggestions follow it; what was typed or picked stays. */
  function setArea(areaId: string | null): void {
    const current = fill.value;
    if (!current) return;
    const given = Object.fromEntries(
      Object.entries(current.values).filter(([key]) => !current.suggested.includes(key)),
    );
    const prefill = prefillForArea({
      ingredients: current.recipe.ingredients,
      home: home.value,
      areaId,
      given,
    });
    current.areaId = areaId;
    current.values = prefill.values;
    current.suggested = prefill.suggested;
  }

  function mark(key: string | null): void {
    if (fill.value) fill.value.marked = key;
  }

  function drop(): void {
    fill.value = null;
    yamlTexts.value = {};
    opened = "";
    // Left without creating: back to the folder it started from, unless one looked elsewhere since
    const studio = useStudioStore();
    if (navigationBefore.value !== null && studio.category === CATEGORY_FILTER.all) {
      studio.category = navigationBefore.value;
    }
    navigationBefore.value = null;
  }

  /**
   * A filling with a folder starts on "Überall" (owner 09.12.: „start ist überall“): the list shows
   * everything that fits, not what the target folder holds. A page that shows everything anyway
   * (Blueprints) stays as it is.
   */
  function showEverything(): void {
    const studio = useStudioStore();
    if (scopeOf(studio.category).kind === "all") return;
    navigationBefore.value = studio.category;
    studio.category = CATEGORY_FILTER.all;
  }

  /**
   * Creates it in HA; the page drops the form after it opened the new entry. HA makes every new
   * automation switched on; with "Gleich einschalten" off the backend switches it off in the same
   * request (`isLeftOn` when HA refused).
   */
  async function create(): Promise<CreatedBlueprintFlow | null> {
    const current = fill.value;
    if (!current || isCreating.value) return null;
    isCreating.value = true;
    const icon = current.icon.trim();
    const categoryPath = current.categoryPath.trim();
    try {
      const created = await createBlueprintFlow({
        ...current.target,
        name: current.name.trim(),
        icon: icon === "" ? null : icon,
        categoryPath: categoryPath === "" ? null : categoryPath,
        areaId: current.areaId,
        labelIds: [...current.labelIds],
        values: withoutEmptyValues(current.values),
        isOn: current.isOn,
      });
      navigationBefore.value = null;
      return created;
    } finally {
      isCreating.value = false;
    }
  }

  const session = computed<FillSession | null>(() => {
    const current = fill.value;
    if (!current) return entrySession.value;
    return {
      recipe: current.recipe,
      values: current.values,
      marked: current.marked,
      setValue,
      mark,
      isEntry: false,
    };
  });

  /**
   * The list belongs to the ingredient: always while filling in; in a finished entry while a
   * thing, a choice or a value that takes a helper is marked (dummy version 74).
   */
  const isListShown = computed(() => {
    if (fill.value) return true;
    const current = entrySession.value;
    const marked = current?.recipe.ingredients.find((item) => item.key === current.marked);
    if (!current || !marked) return false;
    return (
      isPickable(marked) ||
      marked.field === FIELD_KIND.select ||
      marked.field === FIELD_KIND.yaml ||
      (marked.field === FIELD_KIND.slot && slotSectionOf(marked) !== null) ||
      helperUseOf({ recipe: current.recipe, ingredient: marked }) !== null
    );
  });

  /**
   * The places for own steps on the page (SlotLane), by key: each says how to put an entity at
   * the end of its steps (0.17.0, Fund 21). The list column cannot reach into the flow itself.
   */
  const slotEnds = new Map<string, (entityId: string) => void>();

  function registerSlotEnd(key: string, append: (entityId: string) => void): () => void {
    slotEnds.set(key, append);
    return () => {
      if (slotEnds.get(key) === append) slotEnds.delete(key);
    };
  }

  /** A click on a row of a place's list: the same as dropping it at the end of that place. */
  function appendToSlot(key: string, entityId: string): boolean {
    const append = slotEnds.get(key);
    if (!append) return false;
    append(entityId);
    return true;
  }

  /** The flow tab of a finished entry hands in its values; null when it closes. */
  function setEntrySession(next: FillSession | null): void {
    // Another entry's YAML texts are not this one's (unless a form is being filled in)
    if (next !== entrySession.value && !fill.value) yamlTexts.value = {};
    entrySession.value = next;
  }

  return {
    fill,
    session,
    isListShown,
    setEntrySession,
    registerSlotEnd,
    appendToSlot,
    yamlTexts,
    yamlOpen,
    setYamlText,
    forgetYamlTexts,
    devices,
    home,
    isDirty,
    isCreating,
    loadDevices,
    start,
    setValue,
    setArea,
    mark,
    drop,
    showEverything,
    create,
  };
});
