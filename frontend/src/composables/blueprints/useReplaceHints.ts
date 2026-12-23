import { useI18n } from "vue-i18n";

import { useWhyText } from "@/composables/blueprints/useWhyText";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { ReplaceRow } from "@/services/blueprintImportService";

export type ReplaceHint = { tone: "ok" | "warn" | "muted"; text: string };

/**
 * What a row of "Bisherige Blueprint ersetzen?" says below an automation (0.17.3, Fund 82), loudest
 * first: it stands still afterwards; own steps whose place the new text no longer has; own steps that
 * ask for a trigger ID it no longer has; an own value without effect. "Passt" only when none of them.
 * "Wird geprüft …" until HA answered (`row` undefined). When HomeAce cannot read the blueprint so far
 * (`isOldUnread`) nobody knows the places and trigger IDs: the row says that, and a value that goes
 * is a warning then, it may be own steps.
 *
 * @returns A function of the row and the new text's ingredients (they name what is missing and where
 *   steps ask; what is gone comes with its name from the backend).
 */
export function useReplaceHints(): (
  row: ReplaceRow | undefined,
  ingredients: Recipe["ingredients"],
) => ReplaceHint[] {
  const { t } = useI18n();
  const whyOf = useWhyText();
  const quoted = (names: string[]) =>
    names.map((name) => t("blueprints.own.quoted", { name })).join(", ");
  const say = (tone: ReplaceHint["tone"], key: string, params: Record<string, unknown>) => ({
    tone,
    text: t(`blueprints.import.${key}`, params),
  });

  /** Whether it stands still afterwards, in words; null when HA loads it. */
  function stillOf(row: ReplaceRow, nameOf: (key: string) => string): ReplaceHint | null {
    if (row.missing.length > 0) {
      return say("warn", "replaceMissing", { names: quoted(row.missing.map(nameOf)) });
    }
    if (row.refusal === null) return null;
    const why = whyOf(row.why);
    return why === null
      ? say("warn", "replaceRefused", { reason: row.refusal })
      : say("warn", "replaceWhy", { why });
  }

  return (row, ingredients) => {
    if (!row) return [{ tone: "muted", text: t("blueprints.versions.target.loading") }];
    const nameOf = (key: string) => ingredients.find((item) => item.key === key)?.name ?? key;
    const hints: ReplaceHint[] = [];
    const still = stillOf(row, nameOf);
    if (still) hints.push(still);

    const gone = row.unused ?? [];
    const places = gone.filter((item) => item.isPlace).map((item) => item.name);
    if (places.length > 0) hints.push(say("warn", "replaceLostSteps", { names: quoted(places) }));

    const asks = row.lostAsks ?? [];
    if (asks.length > 0) {
      const names = quoted(asks.map((item) => nameOf(item.key)));
      const ids = quoted([...new Set(asks.flatMap((item) => item.ids))]);
      hints.push(say("warn", "replaceLostAsks", { names, ids }));
    }

    if (row.isOldUnread) hints.push(say("warn", "replaceOldUnread", {}));

    const values = gone.filter((item) => !item.isPlace).map((item) => item.name);
    if (values.length > 0) {
      const tone = row.isOldUnread ? "warn" : "muted";
      hints.push(say(tone, "replaceUnused", { names: quoted(values) }));
    }

    return hints.length > 0 ? hints : [{ tone: "ok", text: t("blueprints.versions.target.fits") }];
  };
}
