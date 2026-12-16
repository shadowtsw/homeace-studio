import {
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
} from "../../core/blueprints/import/blueprintFormat";
import type { Recipe } from "../../core/blueprints/recipe/recipe";

/** Languages of the app; the frozen copy's texts are written in the user's. */
export const COPY_LANGUAGES = ["de", "en", "fr", "es", "ru"] as const;
export type CopyLanguage = (typeof COPY_LANGUAGES)[number];
export const DEFAULT_COPY_LANGUAGE: CopyLanguage = "en";

/**
 * What a frozen copy says about itself in HA's blueprint list. It names the result, not how HomeAce
 * does it; `{n}` is the version, `{name}` the blueprint.
 */
const COPY_NOTE: Record<CopyLanguage, string> = {
  de: "Version {n} von „{name}“, eingefroren: Automationen, die auf dieser Version bleiben, laufen damit weiter. HomeAce Studio bietet das Entfernen an, sobald keine Automation sie mehr nutzt.",
  en: "Version {n} of “{name}”, frozen: automations that stay on this version keep running with it. HomeAce Studio offers to remove it once no automation uses it.",
  fr: "Version {n} de « {name} », figée : les automatisations qui restent sur cette version continuent de fonctionner avec elle. HomeAce Studio propose de la supprimer dès qu'aucune automatisation ne l'utilise.",
  es: "Versión {n} de “{name}”, congelada: las automatizaciones que se quedan en esta versión siguen funcionando con ella. HomeAce Studio ofrece eliminarla en cuanto ninguna automatización la use.",
  ru: "Версия {n} «{name}», заморожена: автоматизации, которые остаются на этой версии, продолжают с ней работать. HomeAce Studio предложит удалить её, когда ни одна автоматизация не будет её использовать.",
};

const PARAGRAPH = "\n\n";

/** The name of a frozen copy: "Bad komplett (Version 2)", the blueprint's name cut to fit. */
export function frozenName({ name, number }: { name: string; number: number }): string {
  const suffix = ` (Version ${number})`;
  return name.slice(0, MAX_NAME_LENGTH - suffix.length).trimEnd() + suffix;
}

/** The recipe of a frozen copy: same flow and ingredients, own name, the note above the description. */
export function frozenRecipe({
  recipe,
  number,
  language,
}: {
  recipe: Recipe;
  number: number;
  language: CopyLanguage;
}): Recipe {
  const note = COPY_NOTE[language].replace("{n}", String(number)).replace("{name}", recipe.name);
  const description = recipe.description ? note + PARAGRAPH + recipe.description : note;
  return {
    ...recipe,
    name: frozenName({ name: recipe.name, number }),
    description: description.slice(0, MAX_DESCRIPTION_LENGTH),
  };
}
