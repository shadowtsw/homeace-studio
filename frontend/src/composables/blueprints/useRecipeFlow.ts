import { computed, watch, type Ref } from "vue";

import { useAttributeText } from "@/composables/texts/useAttributeText";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { useStateText } from "@/composables/texts/useStateText";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { fixedPlacesIn } from "@/utils/blueprints/ownPlaces";
import { markedFlow, placesIn, recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";
import { deviceDomainsIn, type ToDisplayFlowOptions } from "@/utils/flow/toDisplayFlow";

/**
 * Everything the flow view needs besides the config, in the UI language: HA's catalog, the words,
 * the names of entities, areas, floors, labels and tags. A recipe's flow and the own steps in its
 * places (0.17 point 6) read the same. `domainsOf`: the integrations of the device blocks shown,
 * whose words HA sends (like `useDisplayFlow`; 0.17 Demo-Fund 3: a blueprint opened directly showed
 * HA's raw keys).
 */
export function useFlowDisplayOptions({ domainsOf }: { domainsOf?: () => string[] } = {}) {
  const editorStore = useEditorStore();
  const settings = useSettingsStore();
  const lookups = useLookupsStore();
  const flowTexts = useFlowTexts();
  const stateText = useStateText();
  const attributeText = useAttributeText();

  watch(
    () => settings.locale,
    (language) => void editorStore.loadCatalog(language),
    { immediate: true },
  );

  // HA's words of device blocks, in the UI language; the store asks each integration once
  watch(
    // As text, so a change elsewhere in the flow does not count as a change
    () => [settings.locale, ...(domainsOf?.() ?? [])].join(","),
    () => {
      const domains = domainsOf?.() ?? [];
      if (domains.length > 0)
        void editorStore.loadDeviceWords({ language: settings.locale, domains });
    },
    { immediate: true },
  );

  const catalog = computed(() => editorStore.catalogs[settings.locale] ?? null);

  const options = computed(() => {
    const areaNames = Object.fromEntries(lookups.areas.map((area) => [area.areaId, area.name]));
    return {
      entityNames: { ...areaNames, ...lookups.entityNames },
      catalog: catalog.value,
      texts: flowTexts.value,
      targetNames: {
        floors: Object.fromEntries(lookups.floors.map((floor) => [floor.floorId, floor.name])),
        labels: Object.fromEntries(lookups.labels.map((label) => [label.labelId, label.name])),
        tags: Object.fromEntries(lookups.tags.map((tag) => [tag.tagId, tag.name])),
      },
      stateText,
      attributeText,
      deviceWords: editorStore.deviceWords[settings.locale],
    } satisfies Omit<ToDisplayFlowOptions, "flow"> & { entityNames: Record<string, string> };
  });

  return { catalog, options };
}

/**
 * A recipe's flow as the flow view shows it, in the UI language, with the places of its
 * ingredients (0.17 scene A2). Uses the same catalog and words as the flow of an automation.
 * `placeText`: what a place shows in a sentence while filling in or changing values (its value),
 * null for the ingredient's name. `ingredientValue`: its value, so HA's words for states are those
 * of the entity filled in (R36-5). `missingPaths`: the fixed values a draft still waits for.
 */
export function useRecipeFlow(
  recipe: Ref<Recipe | null>,
  {
    placeText,
    ingredientValue,
    missingPaths,
  }: {
    placeText?: (key: string) => string | null;
    ingredientValue?: (key: string) => unknown;
    missingPaths?: () => readonly string[];
  } = {},
) {
  // In the recipe a device is often an ingredient (`!input`): the marked flow has text there
  const { catalog, options } = useFlowDisplayOptions({
    domainsOf: () => (recipe.value ? deviceDomainsIn(markedFlow(recipe.value)) : []),
  });
  const lookups = useLookupsStore();

  const displayFlow = computed(() =>
    recipe.value
      ? recipeDisplayFlow({
          recipe: recipe.value,
          ...options.value,
          ...lookups.deviceContext,
          placeText,
          ingredientValue,
          missingPaths: missingPaths?.(),
        })
      : null,
  );

  const places = computed(() => (displayFlow.value ? placesIn(displayFlow.value) : []));

  const fixedPlaces = computed(() => (displayFlow.value ? fixedPlacesIn(displayFlow.value) : []));

  return { displayFlow, catalog, places, fixedPlaces };
}
