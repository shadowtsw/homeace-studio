import { deriveDarkColors } from "@/core/themes/deriveDark";
import {
  STANDARD_COLORS,
  THEME_COLOR_KEYS,
  type FineTokens,
  type ThemeColors,
} from "@/core/themes/themeFormat";

import { STANDARD_THEME_ID, type ThemeDefinition } from "./builtInThemes";

/** What the editor works on until "Speichern" or "Verwerfen". */
export type EditorDraft = {
  /** The own theme being changed; null for a new one (made from scratch or as a copy). */
  ownId: string | null;
  /** A new theme: the ready-made one it starts from; null when an own theme is changed. */
  startId: string | null;
  name: string;
  author: string | null;
  /** null: the theme is dark only (a copy of Mitternacht). */
  light: ThemeColors | null;
  /** The hand-made dark version; not used while it is derived. */
  dark: ThemeColors;
  /** "Dunkel automatisch ableiten". */
  isDarkDerived: boolean;
  isStrong: boolean;
  /** Fine-tuned values of an imported theme stay as they are (no UI yet). */
  fineTokens: FineTokens;
};

/** How a draft starts: a new theme from a ready-made one, or an own theme to change. */
export type EditorStart =
  { kind: "new"; theme: ThemeDefinition; name: string } | { kind: "edit"; theme: ThemeDefinition };

function sameColors(colors: ThemeColors, other: ThemeColors): boolean {
  return THEME_COLOR_KEYS.every((key) => colors[key] === other[key]);
}

/** Own colours for the draft, so editing never changes the theme it started from. */
function copyOf(colors: ThemeColors | null): ThemeColors | null {
  if (!colors) return null;

  return { ...colors };
}

/**
 * The draft from a theme. A new theme from Standard derives its dark version (like the dummy); a
 * copy of another ready-made theme keeps its hand-made one. An own theme derives it when its dark
 * version is exactly the derived one, so no extra field is needed in the file.
 */
export function draftFrom(start: EditorStart): EditorDraft {
  const { theme } = start;
  const light = theme.light;
  const dark = theme.dark ?? deriveDarkColors(light ?? STANDARD_COLORS.light);
  const isFromStandard = start.kind === "new" && theme.id === STANDARD_THEME_ID;
  const isExactlyDerived = light !== null && sameColors(dark, deriveDarkColors(light));
  const isEdit = start.kind === "edit";
  const name = start.kind === "edit" ? (theme.ownName ?? "") : start.name;

  return {
    ownId: isEdit ? theme.id : null,
    startId: isEdit ? null : theme.id,
    name,
    author: theme.author ?? null,
    light: copyOf(light),
    dark: { ...dark },
    isDarkDerived: light !== null && (isFromStandard || isExactlyDerived),
    isStrong: theme.isStrong,
    fineTokens: { light: theme.fineTokens?.light ?? {}, dark: theme.fineTokens?.dark ?? {} },
  };
}
