import { nextTick, onScopeDispose, watch } from "vue";

import type { TileTone } from "@/components/blueprints/recipe/RecipeTile.vue";
import { useRequiredFields, type Focusable } from "@/composables/forms/useRequiredFields";
import { FIELD_STATE, type FormField } from "@/core/blueprints/form/formModel";
import { INGREDIENT_ROLE, type Ingredient } from "@/core/blueprints/recipe/recipe";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useFillOutlineStore } from "@/stores/fillOutlineStore";

type UseFillRequiredOptions = {
  /** The form being filled in; null when none is open. */
  name: () => string | null;
  ingredients: () => Ingredient[];
  fieldOf: (key: string) => FormField | null;
  ingredientOf: (key: string) => Ingredient | null;
  /** Values HA refuses (a duration it cannot read): creating waits until they are fixed. */
  blocked: () => string[];
  nameInput: () => Focusable | null | undefined;
  t: (key: string, params?: Record<string, unknown>) => string;
};

/**
 * What must be filled before "In HA anlegen" (0.17 scene A3): the name and every required
 * ingredient. A click on create outlines the empty ones in their tiles and, through the store, in
 * the ingredient list of the list column; "Noch offen: …" and the cursor go to the first.
 */
export function useFillRequired({
  name,
  ingredients,
  fieldOf,
  ingredientOf,
  blocked,
  nameInput,
  t,
}: UseFillRequiredOptions) {
  const fillStore = useBlueprintFillStore();
  const outline = useFillOutlineStore();

  /** Marks the ingredient; its own input takes the cursor when it has one. */
  function focusIngredient(key: string): void {
    fillStore.mark(key);
    void nextTick(() => {
      const input = document.querySelector<HTMLElement>(`[data-fill-input="${CSS.escape(key)}"]`);
      input?.focus();
    });
  }

  /** The name and every required ingredient: "*", "Noch offen: …", the cursor into the first. */
  const required = useRequiredFields(() => [
    {
      key: "name",
      label: t("blueprints.fill.name"),
      isEmpty: (name()?.trim() ?? "") === "",
      focusTarget: () => nameInput(),
    },
    ...ingredients()
      .filter((item) => item.role === INGREDIENT_ROLE.required)
      .map((item) => ({
        key: item.key,
        label: item.name,
        isEmpty: fieldOf(item.key)?.state === FIELD_STATE.missing,
        focusTarget: () => ({ focus: () => focusIngredient(item.key) }),
      })),
    ...blocked().map((key) => ({
      key: `blocked:${key}`,
      label: ingredientOf(key)?.name ?? key,
      isEmpty: true,
      focusTarget: () => ({ focus: () => focusIngredient(key) }),
    })),
    // A YAML text still being read or refused (0.17 point 6): creating waits for it
    ...fillStore.yamlOpen.map((key) => ({
      key: `yaml:${key}`,
      label: t("blueprints.fill.yaml.open", { name: ingredientOf(key)?.name ?? key }),
      isEmpty: true,
      focusTarget: () => ({ focus: () => focusIngredient(key) }),
    })),
  ]);

  // The list column ("Zutaten") warns about the same empty required ingredients as the tiles
  watch(
    () =>
      ingredients()
        .map((item) => item.key)
        .filter((key) => required.isMarked(key)),
    (keys) => outline.set(keys),
    { immediate: true },
  );
  // The form is gone (created or dropped): the next one starts without outlines
  onScopeDispose(() => outline.set([]));

  function toneOf(key: string): TileTone | null {
    if (fieldOf(key)?.state === FIELD_STATE.wrong) return "wrong";
    return required.isMarked(key) ? "missing" : null;
  }

  return { required, toneOf };
}
