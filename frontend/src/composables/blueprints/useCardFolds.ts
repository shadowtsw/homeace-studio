import { computed, ref, watch, type Ref } from "vue";

import type { FormModel } from "@/core/blueprints/form/formModel";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import * as placeId from "@/utils/blueprints/placeId";

type FoldGroup = "plug" | "fixed";

type UseCardFoldsOptions = {
  recipe: () => Recipe;
  form: () => FormModel;
  isAuthoring: () => boolean;
  /** "Nur meine" of a finished entry: its groups and sections stand open. */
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

  function isSectionOpen(key: string): boolean {
    if (search.value.trim() !== "" || isNarrowed.value) return true;
    const section = recipe().sections.find((item) => item.key === key);
    return openGroups.value[`section:${key}`] ?? !(form().isLarge || section?.collapsed);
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
    if (section?.key && !isSectionOpen(section.key)) toggleSection(section.key);
  }

  watch(marked, (key) => {
    if (key) reveal(placeId.ingredient(key));
  });
  watch(markedFixed, (path) => {
    if (path) reveal(placeId.fixed(path));
  });

  return { isFixedOpen, isPlugOpen, isSectionOpen, toggle, toggleSection, reveal };
}
