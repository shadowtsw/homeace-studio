import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { CATEGORY_FILTER, DETAIL_TAB } from "@/constants/entries";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useCheckupStore } from "@/stores/checkupStore";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useDetailTrailStore } from "@/stores/detailTrailStore";
import { useStudioStore } from "@/stores/studioStore";
import { cardTitleKey } from "@/utils/checkup/cards";

type OpenDetail = { entityId: string; name: string };

type UseDetailBackOptions = {
  /** The open entry or plain entity; null while the detail shows none. */
  openDetail: ComputedRef<OpenDetail | null>;
  /** Opens an entry or entity like a click in the list. */
  select: (entityId: string) => void;
  /** Narrow screens: from the detail layer to the list. */
  toList: () => void;
};

/**
 * Every "← …" of the detail column: after a jump by link to where it started (detailTrailStore),
 * from an entry of the check-up to its card, from one under "Benutzt von" to its blueprint, and
 * from a blueprint opened by "Aus Blueprint: …" to that entry.
 *
 * With open tabs the way to a card or a blueprint is a step of the tab's own trail: only the tab
 * opened from there has it. While the tabs rest it goes by the navigation alone.
 */
export function useDetailBack({ openDetail, select, toList }: UseDetailBackOptions) {
  const { t } = useI18n();
  const studio = useStudioStore();
  const checkup = useCheckupStore();
  const blueprints = useBlueprintsStore();
  const detailTabs = useDetailTabsStore();
  const trail = useDetailTrailStore();
  const isByNavigation = computed(() => !detailTabs.isLive && openDetail.value !== null);

  /**
   * Check-up: an entry or a plain entity opened from a card (or by a link from there) leads back to
   * it ("‹ Lange nicht gelaufen").
   */
  const checkupLabel = computed(() =>
    isByNavigation.value && studio.category === CATEGORY_FILTER.checkup
      ? t(cardTitleKey(checkup.card))
      : null,
  );
  /**
   * Blueprints: an entry opened from "Benutzt von" leads back to its blueprint ("‹ Bewegungslicht"),
   * like an entry opened from a check-up card.
   */
  const blueprintLabel = computed(() =>
    isByNavigation.value && studio.category === CATEGORY_FILTER.blueprints
      ? (blueprints.selected?.name ?? null)
      : null,
  );
  const backLabel = computed(() => {
    if (trail.backCard) return t(cardTitleKey(trail.backCard));
    return trail.backLabel ?? checkupLabel.value ?? blueprintLabel.value;
  });

  function onBack(): void {
    // After a jump by link: one step back. Else back to the card or the blueprint, still in the
    // detail column; elsewhere back to the list (phones)
    if (trail.back()) return;
    if (checkupLabel.value || blueprintLabel.value) {
      studio.selectEntry(null);
      return;
    }
    toList();
  }

  /**
   * A link in "Abhängigkeiten" opens another detail; "← <this one>" leads back to this tab
   * (detailTrailStore). Entries and plain entities alike.
   */
  function jumpFromDependencies(to: string): void {
    const here = openDetail.value;
    if (!here) return;

    trail.jump({
      from: { entityId: here.entityId, name: here.name, tab: DETAIL_TAB.dependencies },
      to,
    });
  }

  /** "← <entry>" on a blueprint opened by "Aus Blueprint: …": back to that entry, where it was. */
  function returnFromBlueprint(): void {
    const from = blueprints.returnTo;
    if (!from) return;
    blueprints.returnTo = null;
    studio.selectCategory(from.category);
    select(from.entityId);
  }

  return { backLabel, onBack, jumpFromDependencies, returnFromBlueprint };
}
