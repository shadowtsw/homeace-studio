import type { Recipe } from "@/core/blueprints/recipe/recipe";
import {
  combineVisible,
  VISIBLE_OPERATOR,
  type VisibleCondition,
  type VisibleScalar,
} from "@/core/blueprints/import/visibility";

type Translate = (key: string, values?: Record<string, unknown>) => string;

/**
 * "Nur sichtbar, wenn …" for an ingredient with `visible` (HA 2026.11), its section's conditions
 * included: the inputs by their names in the blueprint, the values as HA's fields show them (on /
 * off for a switch). Null when it is always shown. HomeAce has no editor for it; the line only says
 * what HA does.
 *
 * @example shownWhenText({ recipe, key: "morning_time", t })
 *   // "Nur sichtbar, wenn „Morgens öffnen“ = an."
 */
export function shownWhenText({
  recipe,
  key,
  t,
}: {
  recipe: Recipe;
  key: string;
  t: Translate;
}): string | null {
  const ingredient = recipe.ingredients.find((item) => item.key === key);
  if (!ingredient) return null;
  const section = recipe.sections.find((item) => item.key === ingredient.section);
  const shownWhen = combineVisible(section?.visible, ingredient.visible);
  if (shownWhen === true) return null;
  if (shownWhen === false) return t("blueprints.visible.never");

  const nameOf = (field: string) =>
    recipe.ingredients.find((item) => item.key === field)?.name ?? field;
  const scalar = (value: VisibleScalar): string => {
    if (typeof value === "boolean")
      return t(value ? "blueprints.visible.on" : "blueprints.visible.off");
    if (typeof value === "string") return t("blueprints.own.quoted", { name: value });
    return String(value);
  };
  const conditionText = (condition: VisibleCondition) => {
    const field = nameOf(condition.field);
    const list = Array.isArray(condition.value) ? condition.value : [];
    const single =
      Array.isArray(condition.value) || condition.value === undefined ? "" : condition.value;
    switch (condition.operator ?? VISIBLE_OPERATOR.eq) {
      case VISIBLE_OPERATOR.eq:
        return t("blueprints.visible.eq", { field, value: scalar(single) });
      case VISIBLE_OPERATOR.notEq:
        return t("blueprints.visible.notEq", { field, value: scalar(single) });
      case VISIBLE_OPERATOR.in:
        return t("blueprints.visible.in", { field, values: list.map(scalar).join(", ") });
      case VISIBLE_OPERATOR.notIn:
        return t("blueprints.visible.notIn", { field, values: list.map(scalar).join(", ") });
      case VISIBLE_OPERATOR.exists:
        return t("blueprints.visible.exists", { field });
      default:
        return t("blueprints.visible.notExists", { field });
    }
  };
  return t("blueprints.visible.onlyWhen", {
    conditions: shownWhen.map(conditionText).join(` ${t("blueprints.visible.and")} `),
  });
}
