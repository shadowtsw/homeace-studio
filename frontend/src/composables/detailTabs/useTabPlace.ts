import { computed, ref, type ComputedRef, type Ref } from "vue";

import { CATEGORY_FILTER } from "@/constants/entries";
import { ENTITY_ID } from "@/core/entityId";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import { useStudioStore } from "@/stores/studioStore";
import { isEntryStep, type AnyStep, type PageStep } from "@/utils/detailTabs/trail";

/** Nodes of the navigation that show a page of their own while no entry is open. */
const PAGE_CATEGORIES: readonly string[] = [CATEGORY_FILTER.checkup, CATEGORY_FILTER.blueprints];

type TabPlace = {
  /**
   * An empty tab the user turned to ("+", a tab, "x") stands in front of the card or the blueprint.
   * It ends when one of them is chosen again.
   */
  isEmptyInFront: Ref<boolean>;
  isTabPlace: ComputedRef<boolean>;
  openPage: () => PageStep | null;
  pageBehind: (trail: readonly AnyStep[]) => PageStep | null;
  pickPage: (page: PageStep) => void;
};

/**
 * Where the detail column shows a tab, and which page it shows elsewhere (part of
 * `detailTabsStore`): the cards of the check-up and the blueprints share the column with the tabs.
 */
export function useTabPlace(): TabPlace {
  const studio = useStudioStore();
  const fillStore = useBlueprintFillStore();
  const own = useOwnBlueprintStore();
  const checkup = useCheckupStore();
  const blueprints = useBlueprintsStore();

  const isEmptyInFront = ref(false);

  /**
   * Whether the detail shows a tab, perhaps an empty one, instead of a page without tabs: a
   * blueprint being filled in or made, a new group, and a card or a blueprint while no entry is
   * open. The tabs wait behind such a page as they are.
   */
  const isTabPlace = computed(() => {
    if (fillStore.fill || own.fresh) return false;
    if (studio.selectedEntityId !== null) return ENTITY_ID.test(studio.selectedEntityId);
    return isEmptyInFront.value || !PAGE_CATEGORIES.includes(studio.category);
  });

  /** The card or the blueprint an entry opens from now; null elsewhere. */
  function openPage(): PageStep | null {
    if (studio.category === CATEGORY_FILTER.checkup) return { card: checkup.card };
    const blueprint = blueprints.selected;
    if (studio.category !== CATEGORY_FILTER.blueprints || !blueprint) return null;

    const { domain, path, name } = blueprint;
    return { blueprint: { domain, path }, name };
  }

  /**
   * The card or the blueprint a tab's entry was opened from, as long as the navigation still stands
   * there. When that entry is deleted, this page shows again instead of the next tab.
   */
  function pageBehind(trail: readonly AnyStep[]): PageStep | null {
    const page = trail.find((step): step is PageStep => !isEntryStep(step));
    if (!page) return null;

    const category = "card" in page ? CATEGORY_FILTER.checkup : CATEGORY_FILTER.blueprints;
    return studio.category === category ? page : null;
  }

  /** The list on the left marks this card or blueprint; it shows once no entry is open. */
  function pickPage(page: PageStep): void {
    if ("card" in page) checkup.pick(page.card);
    else blueprints.pick(page.blueprint);
  }

  return { isEmptyInFront, isTabPlace, openPage, pageBehind, pickPage };
}
