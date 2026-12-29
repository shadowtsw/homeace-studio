import { computed, watch, type Ref } from "vue";

import { useOwnAsks } from "@/composables/blueprints/useOwnAsks";
import { useOptionMarks } from "@/composables/flow/useOptionMarks";
import { useAttributeText } from "@/composables/texts/useAttributeText";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { useStateText } from "@/composables/texts/useStateText";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { withMissingFields } from "@/utils/blueprints/missingFields";
import { fixedPlacesIn } from "@/utils/blueprints/ownPlaces";
import { ownUserCount, placesFilledElsewhere } from "@/utils/blueprints/ownUsers";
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
      // Two entities with one name: their chips carry the ID (0.17.3), in a recipe as in any flow
      doubleNameIds: lookups.doubleNameIds,
    } satisfies Omit<ToDisplayFlowOptions, "flow"> & { entityNames: Record<string, string> };
  });

  return { catalog, options };
}

/**
 * A recipe's flow as the flow view shows it, in the UI language, with the places of its
 * ingredients (0.17 scene A2). Uses the same catalog and words as the flow of an automation.
 * `placeText`: what a place shows in a sentence while filling in or changing values (its value),
 * null for the ingredient's name. `ingredientValue`: its value, so HA's words for states are those
 * of the entity filled in (R36-5). `draft`: an own blueprint being edited, for the fixed values it
 * still waits for and the places its automations fill themselves (Session 109, gap 1).
 */
export function useRecipeFlow(
  recipe: Ref<Recipe | null>,
  {
    placeText,
    ingredientValue,
    draft,
  }: {
    placeText?: (key: string) => string | null;
    ingredientValue?: (key: string) => unknown;
    draft?: () => OwnDraft | null | undefined;
  } = {},
) {
  // In the recipe a device is often an ingredient (`!input`): the marked flow has text there
  const { catalog, options } = useFlowDisplayOptions({
    domainsOf: () => (recipe.value ? deviceDomainsIn(markedFlow(recipe.value)) : []),
  });
  const lookups = useLookupsStore();
  // Who asks for which trigger ID in its places (Session 140): asked while a draft is edited
  const { asks } = useOwnAsks(() => draft?.(), { isLoading: Boolean(draft) });

  const shownFlow = computed(() => {
    if (!recipe.value) return null;
    const shown = recipeDisplayFlow({
      recipe: recipe.value,
      ...options.value,
      ...lookups.deviceContext,
      placeText,
      ingredientValue,
      ...ownParts(recipe.value),
    });
    // A fixed value still missing where the flow view has no field of its own (0.17.3)
    const current = draft?.();
    return current ? withMissingFields(shown, current) : shown;
  });

  const displayFlow = useOptionMarks(shownFlow);

  /**
   * An own blueprint: the fixed values it waits for, and the places whose own steps its automations
   * keep as they wrote them, so a renamed ID never follows there (Session 109, gap 1): by name once
   * the backend said who asks (Session 140), else in general.
   */
  function ownParts(shown: Recipe) {
    const current = draft?.();
    if (!current) return {};
    const users = ownUserCount(useBlueprintsStore().allRows, current.target);
    return {
      missingPaths: current.missing,
      ownStepsElsewhere: placesFilledElsewhere(shown, users),
      ...(asks.value && { ownAsks: asks.value }),
    };
  }

  const places = computed(() => (displayFlow.value ? placesIn(displayFlow.value) : []));

  const fixedPlaces = computed(() => (displayFlow.value ? fixedPlacesIn(displayFlow.value) : []));

  return { displayFlow, catalog, places, fixedPlaces };
}
