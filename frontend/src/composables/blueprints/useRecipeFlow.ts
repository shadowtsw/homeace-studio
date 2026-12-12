import { computed, watch, type Ref } from "vue";

import { useAttributeText } from "@/composables/texts/useAttributeText";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { useStateText } from "@/composables/texts/useStateText";
import type { Recipe } from "@/core/blueprints/recipe";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { placesIn, recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";
import type { ToDisplayFlowOptions } from "@/utils/flow/toDisplayFlow";

/**
 * Everything the flow view needs besides the config, in the UI language: HA's catalog, the words,
 * the names of entities, areas, floors, labels and tags. A recipe's flow and the own steps in its
 * places (0.17 point 6) read the same.
 */
export function useFlowDisplayOptions() {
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
 * null for the ingredient's name.
 */
export function useRecipeFlow(
  recipe: Ref<Recipe | null>,
  { placeText }: { placeText?: (key: string) => string | null } = {},
) {
  const { catalog, options } = useFlowDisplayOptions();
  const lookups = useLookupsStore();

  const displayFlow = computed(() =>
    recipe.value
      ? recipeDisplayFlow({
          recipe: recipe.value,
          ...options.value,
          ...lookups.deviceContext,
          placeText,
        })
      : null,
  );

  const places = computed(() => (displayFlow.value ? placesIn(displayFlow.value) : []));

  return { displayFlow, catalog, places };
}
