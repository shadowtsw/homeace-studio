import { useI18n } from "vue-i18n";

import { stripTags } from "@/core/blueprints/import/htmlTags";

/**
 * The hint under a typed name or description of an own blueprint when saving drops a real HTML
 * tag from it (core `stripTags`, the same rule the server uses; review 16.12., finding 13 v2):
 * "Wird ohne HTML-Tags gespeichert: „Wichtig“". A compared text like "Lux < 30" gets none.
 *
 * @returns A function giving the hint for a text, or undefined when nothing would be dropped.
 */
export function useTagHint(): (text: string | null | undefined) => string | undefined {
  const { t } = useI18n();

  return (text) => {
    if (!text) return undefined;
    const strip = stripTags(text);
    return strip.removed > 0
      ? t("blueprints.own.tagsStripped", { text: strip.text.trim() })
      : undefined;
  };
}
