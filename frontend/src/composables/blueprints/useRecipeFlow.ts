import { computed, watch, type Ref } from "vue";

import { useAttributeText } from "@/composables/texts/useAttributeText";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { useStateText } from "@/composables/texts/useStateText";
import type { Recipe } from "@/core/blueprints/recipe";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { placesIn, recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";

/**
 * A recipe's flow as the flow view shows it, in the UI language, with the places of its
 * ingredients (0.17 scene A2). Uses the same catalog and words as the flow of an automation.
 */
export function useRecipeFlow(recipe: Ref<Recipe | null>) {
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

  const displayFlow = computed(() => {
    if (!recipe.value) return null;
    const areaNames = Object.fromEntries(lookups.areas.map((area) => [area.areaId, area.name]));
    return recipeDisplayFlow({
      recipe: recipe.value,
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
    });
  });

  const places = computed(() => (displayFlow.value ? placesIn(displayFlow.value) : []));

  return { displayFlow, catalog, places };
}
