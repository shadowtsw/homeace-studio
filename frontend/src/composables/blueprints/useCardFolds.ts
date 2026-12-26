import { computed, ref, watch, type Ref } from "vue";

import type { FormModel } from "@/core/blueprints/form/formModel";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import * as placeId from "@/utils/blueprints/placeId";

type FoldGroup = "plug" | "fixed";

type UseCardFoldsOptions = {
  recipe: () => Recipe;
  form: () => FormModel;
  isAuthoring: () => boolean;
  /** "Geändert" of a finished entry: its groups and sections stand open. */
  isNarrowed: Ref<boolean>;
  /** A search opens every section. */
  search: Ref<string>;
  marked: () => string | null;
  markedFixed: () => string | null | undefined;
};

/**
 * Which groups of the recipe card are folded (0.17, dummy version 74): "Kannst du anschließen" open
 * up to six, "Fest eingestellt" open on an own blueprint, the sections of a large blueprint folded.
 * A click folds or opens one. A tile marked from elsewhere (the flow, "Noch offen: …") opens its
 * group, and so does a tile whose window follows it into another group (`reveal`, Fund 35).
 */
export function useCardFolds({
  recipe,
  form,
  isAuthoring,
  isNarrowed,
  search,
  marked,
  markedFixed,
}: UseCardFoldsOptions) {
  /** Folded or open by a click; until then the rule of the form decides. */
  const openGroups = ref<Record<string, boolean>>({});

  /** Open on an own blueprint (it is edited there), folded on others. */
  const isFixedOpen = computed(() => openGroups.value.fixed ?? isAuthoring());
  const isPlugOpen = computed(
    () => openGroups.value.plug ?? (isNarrowed.value || form().isPlugOpen),
  );

  /** Whether a section is open by itself, without a search or "Geändert" holding it open. */
  function isSectionOpenOwn(key: string): boolean {
    const section = recipe().sections.find((item) => item.key === key);
    return openGroups.value[`section:${key}`] ?? !(form().isLarge || section?.collapsed);
  }

  function isSectionOpen(key: string): boolean {
    return search.value.trim() !== "" || isNarrowed.value || isSectionOpenOwn(key);
  }

  function toggle(group: FoldGroup): void {
    const isOpen = group === "plug" ? isPlugOpen.value : isFixedOpen.value;
    openGroups.value = { ...openGroups.value, [group]: !isOpen };
  }

  function toggleSection(key: string): void {
    openGroups.value = { ...openGroups.value, [`section:${key}`]: !isSectionOpen(key) };
  }

  /** Opens the folded group a tile stands in now: `in:<key>` or `fx:<path>`. */
  function reveal(place: string): void {
    if (placeId.isFixed(place)) {
      if (!isFixedOpen.value) toggle("fixed");
      return;
    }
    const key = placeId.keyOf(place);
    if (form().plug.includes(key) && !isPlugOpen.value) toggle("plug");
    const section = form().settings.find((item) => item.fields.includes(key));
    // Not `isSectionOpen`: a search holds the section open only while it stands, so it is
    // remembered as open for the time after it
    if (section?.key && !isSectionOpenOwn(section.key)) {
      openGroups.value = { ...openGroups.value, [`section:${section.key}`]: true };
    }
  }

  // A search ends "Geändert": the plug group it held open stays open, it does not fold while typing
  watch(isNarrowed, (isNow, wasBefore) => {
    const isHeldByNarrowing = wasBefore && !isNow && !form().isPlugOpen;
    if (isHeldByNarrowing && search.value.trim() !== "" && openGroups.value.plug === undefined) {
      openGroups.value = { ...openGroups.value, plug: true };
    }
  });

  watch(marked, (key) => {
    if (key) reveal(placeId.ingredient(key));
  });
  watch(markedFixed, (path) => {
    if (path) reveal(placeId.fixed(path));
  });

  return { isFixedOpen, isPlugOpen, isSectionOpen, toggle, toggleSection, reveal };
}
