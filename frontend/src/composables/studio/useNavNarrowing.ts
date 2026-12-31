import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useFlowDisplayOptions } from "@/composables/blueprints/useRecipeFlow";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import {
  helperFitCountsFor,
  slotSectionOf,
  stepFitCountsFor,
  type FitCounts,
} from "@/utils/blueprints/fillCandidates";
import { isPickable } from "@/utils/blueprints/fillValues";
import { helperUseOf } from "@/utils/blueprints/helperValues";
import { thingFitCountsFor } from "@/utils/blueprints/targetCandidates";

/** What the navigation column does while the list of a filled-in blueprint stands. */
export function useNavNarrowing() {
  const { t } = useI18n();
  const lookups = useLookupsStore();
  const fillStore = useBlueprintFillStore();
  const { catalog } = useFlowDisplayOptions();

  /**
   * While a thing of a blueprint is marked, the navigation narrows the list "Passt zu: …" and counts
   * only what fits there (dummy version 74); otherwise the entries as always.
   */
  const fitCounts = computed((): FitCounts | null => {
    const session = fillStore.isListShown ? fillStore.session : null;
    const key = session?.marked;
    const ingredient = key
      ? session.recipe.ingredients.find((item) => item.key === key)
      : undefined;
    if (!session || !ingredient) return null;
    const entities = lookups.entitiesWithFolders;
    const slotSection = slotSectionOf(ingredient);
    if (ingredient.field === FIELD_KIND.slot && slotSection) {
      return stepFitCountsFor({ section: slotSection, entities, catalog: catalog.value });
    }
    if (!isPickable(ingredient)) {
      const use = helperUseOf({ recipe: session.recipe, ingredient });
      return use ? helperFitCountsFor({ domains: use.domains, entities }) : null;
    }
    return thingFitCountsFor({
      ingredient,
      entities,
      devices: fillStore.devices,
      home: fillStore.home,
    });
  });

  /**
   * While the list of the filling stands and nothing narrows it, the navigation would only change a
   * filter nobody sees (Fund 204): it is locked and says why.
   */
  const lockReason = computed((): string | null => {
    const session = fillStore.isListShown ? fillStore.session : null;
    if (!session || fitCounts.value) return null;
    const name = session.recipe.ingredients.find((item) => item.key === session.marked)?.name;
    return name === undefined
      ? t("blueprints.fill.list.navPick")
      : t("blueprints.fill.list.navNothing", { name });
  });

  return { fitCounts, lockReason };
}
