import { computed, ref, watch, type Ref } from "vue";

import type { FormModel } from "@/core/blueprints/form/formModel";
import type { Recipe } from "@/core/blueprints/recipe/recipe";

/** What the recipe card of a finished entry shows: every optional value, or only the changed ones. */
export const CARD_VIEW = { all: "all", changed: "changed" } as const;
export type CardView = (typeof CARD_VIEW)[keyof typeof CARD_VIEW];

type UseCardNarrowingOptions = {
  recipe: () => Recipe;
  form: () => FormModel;
  /** Whether a value is changed against the blueprint's default; absent: no such switch. */
  isMine: () => ((key: string) => boolean) | undefined;
  marked: () => string | null;
  /** A search shows every setting that matches, whatever the view. */
  search: Ref<string>;
};

/**
 * "Alle | Geändert" of a large blueprint in a finished entry (0.17-Fund 42). The card starts on
 * "Geändert" only when something is changed, otherwise on "Alle", so the first look is never an
 * empty card. A tile marked while narrowed stays, so a value set back to its default does not vanish.
 */
export function useCardNarrowing({
  recipe,
  form,
  isMine,
  marked,
  search,
}: UseCardNarrowingOptions) {
  const canNarrow = computed(() => Boolean(isMine()) && form().isLarge);
  const settingKeys = computed(() => form().settings.flatMap((section) => section.fields));
  /** What the switch is about: the optional things and the settings. */
  const optionalKeys = computed(() => [...form().plug, ...settingKeys.value]);
  const allCount = computed(() => optionalKeys.value.length);
  const changedCount = computed(
    () => optionalKeys.value.filter((key) => isMine()?.(key) ?? false).length,
  );

  const startView = (): CardView => (changedCount.value > 0 ? CARD_VIEW.changed : CARD_VIEW.all);
  const view = ref<CardView>(startView());
  const isNarrowed = computed(
    () => canNarrow.value && view.value === CARD_VIEW.changed && search.value.trim() === "",
  );

  /** Tiles marked while narrowed stay. */
  const kept = ref<ReadonlySet<string>>(new Set());
  watch(marked, (_key, previous) => {
    if (previous && isNarrowed.value) kept.value = new Set([...kept.value, previous]);
  });
  // Another entry starts again by the same rule
  watch(recipe, () => {
    view.value = startView();
    kept.value = new Set();
  });

  function isShown(key: string): boolean {
    return (
      !isNarrowed.value || key === marked() || kept.value.has(key) || (isMine()?.(key) ?? true)
    );
  }

  return { canNarrow, view, isNarrowed, allCount, changedCount, isShown };
}
