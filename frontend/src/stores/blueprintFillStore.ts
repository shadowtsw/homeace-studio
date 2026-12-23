import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";

import { CATEGORY_FILTER } from "@/constants/entries";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import type { HomeFacts } from "@/core/blueprints/form/formModel";
import { prefillForArea } from "@/core/blueprints/form/prefill";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import {
  createBlueprintFlow,
  fetchDevices,
  type BlueprintRef,
  type CreatedBlueprintFlow,
  type DeviceOption,
} from "@/services/blueprintsService";
import { useYamlTexts, type YamlText } from "@/composables/blueprints/useYamlTexts";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { scopeOf, slotSectionOf } from "@/utils/blueprints/fillCandidates";
import type { Raw } from "@/core/blueprints/import/tree";
import { withoutEmptyValues } from "@/core/blueprints/import/selectors";
import { firstOpenKey, homeFactsOf, isPickable } from "@/utils/blueprints/fillValues";
import { helperUseOf } from "@/utils/blueprints/helperValues";
import { createSlotEnds } from "@/utils/blueprints/slotEnds";

export type { YamlText };
export type { SlotAppend } from "@/utils/blueprints/slotEnds";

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
  const busy = useBusyStore();
  /** "Verwenden" is still reading what the form needs; its button waits. */
  const isStarting = computed(() => busy.isBusy(BUSY_KEY.fillStart));

  const fill = ref<BlueprintFill | null>(null);
  const devices = ref<DeviceOption[]>([]);
  const hasDevices = ref(false);
  const isCreating = ref(false);
  /** The values of the open finished entry (A4), handed in by its flow tab. */
  const entrySession = shallowRef<FillSession | null>(null);
  const { yamlTexts, setYamlText, forgetYamlTexts, yamlOpen } = useYamlTexts();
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
      withoutEmptyValues({ values: current.values, inputs: current.recipe.ingredients }),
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
    await busy.track(BUSY_KEY.fillStart, () =>
      Promise.all([loadDevices(), lookups.catchUpGroups()]),
    );
    const prefill = prefillForArea({ ingredients: recipe.ingredients, home: home.value, areaId });
    const folderName = categoryPath?.split("/").pop() ?? "";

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
      marked: firstOpenKey({ recipe, values: prefill.values }),
    };
    forgetYamlTexts();
    opened = snapshot(fill.value);
  }

  /** The name of the new flow, as typed. */
  function setName(name: string): void {
    if (fill.value) fill.value.name = name;
  }

  function setIcon(icon: string): void {
    if (fill.value) fill.value.icon = icon;
  }

  /** The folder path, as typed or picked. */
  function setCategoryPath(path: string): void {
    if (fill.value) fill.value.categoryPath = path;
  }

  /** "Gleich einschalten" (automations only). */
  function setIsOn(isOn: boolean): void {
    if (fill.value) fill.value.isOn = isOn;
  }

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
    forgetYamlTexts();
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
        values: withoutEmptyValues({ values: current.values, inputs: current.recipe.ingredients }),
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
    // An entry's recipe is gone while "Wert eintragen …" reads another version; its view takes the
    // session back only after the page was drawn once more (0.17.2)
    if (!current) return entrySession.value?.recipe ? entrySession.value : null;
    const { recipe, values, marked } = current;
    return { recipe, values, marked, setValue, mark, isEntry: false };
  });

  /**
   * The list belongs to the ingredient: always while filling in; in a finished entry while a
   * thing, a choice or a value that takes a helper is marked (dummy version 74).
   */
  const isListShown = computed(() => {
    if (fill.value) return true;
    const current = session.value;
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

  /** The places for own steps on the page (lanes and tiles) by key: the list column reaches them. */
  const slotEnds = createSlotEnds();

  /** The flow tab of a finished entry hands in its values; null when it closes. */
  function setEntrySession(next: FillSession | null): void {
    // Another entry's YAML texts are not this one's (unless a form is being filled in)
    if (next !== entrySession.value && !fill.value) forgetYamlTexts();
    entrySession.value = next;
  }

  return {
    fill,
    isStarting,
    session,
    isListShown,
    setEntrySession,
    registerSlotEnd: slotEnds.registerLane,
    registerTileEnd: slotEnds.registerTile,
    /** A click on a row of a place's list: at its lane, or at its tile while the flow is folded. */
    appendToSlot: slotEnds.append,
    /** Let go on a place's tile: at the tile, the page stays where it is (Fund 36). */
    appendAtTile: slotEnds.appendAtTile,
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
    setName,
    setIcon,
    setCategoryPath,
    setIsOn,
    setArea,
    mark,
    drop,
    showEverything,
    create,
  };
});
