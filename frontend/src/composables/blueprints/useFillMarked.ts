import { computed } from "vue";

import { useBlueprintFillStore } from "@/stores/blueprintFillStore";

/** The marked ingredient of the form that is being filled in, and its value. */
export function useFillMarked() {
  const fillStore = useBlueprintFillStore();

  const current = computed(() => fillStore.session);
  const ingredient = computed(() => {
    const key = current.value?.marked;
    return key
      ? (current.value?.recipe.ingredients.find((item) => item.key === key) ?? null)
      : null;
  });
  const value = computed(() =>
    ingredient.value ? current.value?.values[ingredient.value.key] : undefined,
  );

  function setValue(next: unknown): void {
    if (ingredient.value) current.value?.setValue(ingredient.value.key, next);
  }

  return { current, ingredient, value, setValue };
}
