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

/** Name and description of a blueprint, as HA's list and the recipe both have them. */
export type CopyTexts = { name: string; description: string };

const noteOf = ({
  language,
  number,
  name,
}: {
  language: CopyLanguage;
  number: number;
  name: string;
}) => COPY_NOTE[language].replace("{n}", String(number)).replace("{name}", name);

/** Name and description of the frozen copy of version `number`: the note above the description. */
function frozenTexts({
  name,
  description,
  number,
  language,
}: CopyTexts & { number: number; language: CopyLanguage }): CopyTexts {
  const note = noteOf({ language, number, name });
  const full = description ? note + PARAGRAPH + description : note;
  return { name: frozenName({ name, number }), description: full.slice(0, MAX_DESCRIPTION_LENGTH) };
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
  const { name, description } = recipe;
  return { ...recipe, ...frozenTexts({ name, description, number, language }) };
}

/**
 * The texts the frozen copy of version `number` was made from, when `texts` are exactly such a copy's
 * (Fund 118): the name ends in " (Version N)", the description starts with the note in one of the
 * app's languages, and freezing the texts found gives `texts` again, letter for letter. Null for any
 * other texts: a blueprint the user named "Bad v2", or a copy whose name or note was changed by hand.
 */
export function unfrozenTexts({
  number,
  ...texts
}: CopyTexts & { number: number }): CopyTexts | null {
  const suffix = ` (Version ${number})`;
  for (const language of COPY_LANGUAGES) {
    // The name from the note (it holds the whole name, the copy's own name may be cut) or the suffix
    const names = new Set<string>();
    if (texts.name.endsWith(suffix)) names.add(texts.name.slice(0, -suffix.length));
    const [head = "", tail = ""] = noteOf({ language, number, name: "{name}" }).split("{name}");
    if (tail !== "" && texts.description.startsWith(head)) {
      let at = texts.description.indexOf(tail, head.length);
      for (; at >= 0; at = texts.description.indexOf(tail, at + 1)) {
        names.add(texts.description.slice(head.length, at));
      }
    }
    for (const name of names) {
      const note = noteOf({ language, number, name });
      const description = texts.description.startsWith(note + PARAGRAPH)
        ? texts.description.slice(note.length + PARAGRAPH.length)
        : "";
      const again = frozenTexts({ name, description, number, language });
      if (name !== "" && again.name === texts.name && again.description === texts.description) {
        return { name, description };
      }
    }
  }
  return null;
}
