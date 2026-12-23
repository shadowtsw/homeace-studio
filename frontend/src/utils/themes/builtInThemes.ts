import { deriveDarkColors } from "@/core/themes/deriveDark";
import type { OwnTheme } from "@/core/themes/ownThemes";
import {
  COLOR_MODE,
  STANDARD_COLORS,
  type CheckedTheme,
  type ColorMode,
  type ThemeColors,
  type ThemeToken,
  type ThemeTokens,
} from "@/core/themes/themeFormat";

import { STANDARD_TOKENS } from "./standardTokens";
import { deriveTokens, withFineTokens } from "./tokens";

/**
 * A theme: a light and a dark version of its colours (one of them may be missing, e.g. a theme that
 * is dark only). Ready-made themes take name and note from the locales
 * (settings.appearance.themes.<id>); own themes bring their own.
 */
export type ThemeDefinition = {
  id: string;
  light: ThemeColors | null;
  dark: ThemeColors | null;
  /** Stronger lines and quiet texts (the Kontrast theme). */
  isStrong: boolean;
  /** Single values on top of the derived ones, per version (prepared pro mode, no UI yet). */
  fineTokens?: Partial<Record<ColorMode, Partial<ThemeTokens>>>;
  /** Own themes only: the name the user gave or the file brought, and its maker. */
  ownName?: string;
  author?: string | null;
  /** "Wie mein HA": colours and brightness come from Home Assistant. */
  followsHa?: boolean;
  /** The name of the HA theme in use, when HA's page tells it. */
  haThemeName?: string | null;
};

export const STANDARD_THEME_ID = "standard";

type BlueprintPair = Pick<ThemeTokens, "--kind-blueprint" | "--kind-blueprint-soft">;

/**
 * The ready-made themes, in the order the window shows them. Own names, no copies of known
 * palettes; "Wenn", "Und nur wenn" and "Dann" keep their families (orange, teal, blue) in every theme.
 */
export const BUILT_IN_THEMES: readonly ThemeDefinition[] = [
  {
    id: STANDARD_THEME_ID,
    // The base colours of today's look: the start for a copy, and what a file lacks
    light: STANDARD_COLORS.light,
    dark: STANDARD_COLORS.dark,
    isStrong: false,
  },
  {
    id: "fjord",
    light: {
      background: "#eaf0f4",
      surface: "#ffffff",
      text: "#1c2733",
      accent: "#3b6e8f",
      flowWhen: "#a8640f",
      flowIf: "#14756b",
      flowThen: "#3b5bb5",
    },
    dark: {
      background: "#0f151b",
      surface: "#17212b",
      text: "#dde6ee",
      accent: "#7fb2d4",
      flowWhen: "#e6a45a",
      flowIf: "#5cc2b3",
      flowThen: "#8fa8f0",
    },
    isStrong: false,
  },
  {
    id: "forest",
    light: {
      background: "#ecf1e8",
      surface: "#fbfdf8",
      text: "#1f2a1c",
      accent: "#2f6b3a",
      flowWhen: "#a3611a",
      flowIf: "#1d7a6a",
      flowThen: "#3d5ba8",
    },
    dark: {
      background: "#0e140f",
      surface: "#162017",
      text: "#e0ead9",
      accent: "#7cc48a",
      flowWhen: "#e3a560",
      flowIf: "#5ec4ad",
      flowThen: "#91a6ee",
    },
    isStrong: false,
  },
  {
    id: "sand",
    light: {
      background: "#f5efe6",
      surface: "#fffbf5",
      text: "#2e241b",
      accent: "#b4532a",
      flowWhen: "#a8600f",
      flowIf: "#1f7468",
      flowThen: "#4258a8",
    },
    dark: {
      background: "#16110c",
      surface: "#221a13",
      text: "#efe4d6",
      accent: "#e58a5f",
      flowWhen: "#e8a75a",
      flowIf: "#62c1b0",
      flowThen: "#98a9ea",
    },
    isStrong: false,
  },
  {
    id: "midnight",
    light: null,
    dark: {
      background: "#000000",
      surface: "#0b0d12",
      text: "#d7dbe4",
      accent: "#8a9cff",
      flowWhen: "#d9953f",
      flowIf: "#3fb3a3",
      flowThen: "#7f93f5",
    },
    isStrong: false,
  },
  {
    id: "contrast",
    light: {
      background: "#ffffff",
      surface: "#ffffff",
      text: "#000000",
      accent: "#0033cc",
      flowWhen: "#8a4500",
      flowIf: "#005c50",
      flowThen: "#1f3fbf",
    },
    dark: {
      background: "#000000",
      surface: "#000000",
      text: "#ffffff",
      accent: "#ffd400",
      flowWhen: "#ffb347",
      flowIf: "#4fe0cc",
      flowThen: "#9fb4ff",
    },
    isStrong: true,
  },
];

/** Standard: always there, the fallback for an unknown or broken theme. */
export const STANDARD_THEME: ThemeDefinition = BUILT_IN_THEMES[0] ?? {
  id: STANDARD_THEME_ID,
  light: null,
  dark: null,
  isStrong: false,
};

/**
 * The version a theme shows: the wanted one if the theme has it, otherwise the one it has
 * (Mitternacht is dark only).
 */
export function modeOfTheme({
  theme,
  wanted,
}: {
  theme: ThemeDefinition;
  wanted: ColorMode;
}): ColorMode {
  if (theme[wanted]) return wanted;

  return theme.dark ? COLOR_MODE.dark : COLOR_MODE.light;
}

/** Whether the theme has only one version, so the light/dark switch has no say. */
export function hasSingleMode(theme: ThemeDefinition): boolean {
  return !theme.light || !theme.dark;
}

function isReadyMade(theme: ThemeDefinition): boolean {
  return BUILT_IN_THEMES.some((entry) => entry.id === theme.id);
}

/**
 * The blueprint green of Standard. Every ready-made theme shows it as it is; an own theme and "Wie
 * mein HA" have no colour for blueprints among their seven and derive it from "in Ordnung".
 */
function blueprintPair(mode: ColorMode): BlueprintPair {
  const standard = STANDARD_TOKENS[mode];

  return {
    "--kind-blueprint": standard["--kind-blueprint"],
    "--kind-blueprint-soft": standard["--kind-blueprint-soft"],
  };
}

/**
 * Every token of a theme in one version. Standard returns its exact values; the others are derived
 * from their colours (the ready-made ones with Standard's blueprint green), then fine-tuned values
 * are laid on top where they keep the floor.
 *
 * @returns The tokens and the fine values that were dropped for falling below the floor.
 */
export function themeTokens({ theme, mode }: { theme: ThemeDefinition; mode: ColorMode }): {
  tokens: ThemeTokens;
  droppedTokens: ThemeToken[];
} {
  const colors = theme[mode];
  if (theme.id === STANDARD_THEME_ID || !colors) {
    return { tokens: STANDARD_TOKENS[mode], droppedTokens: [] };
  }

  const derived = deriveTokens({ colors, mode, isStrong: theme.isStrong });
  const tokens = isReadyMade(theme) ? { ...derived, ...blueprintPair(mode) } : derived;
  const fineTokens = theme.fineTokens?.[mode] ?? {};

  return withFineTokens({ tokens, fineTokens });
}

/** An own theme (made or imported) as the app shows and applies it. */
export function ownThemeDefinition({ id, theme }: OwnTheme): ThemeDefinition {
  return {
    id,
    light: theme.light,
    dark: theme.dark,
    isStrong: theme.isStrong,
    fineTokens: theme.fineTokens,
    ownName: theme.name,
    author: theme.author,
  };
}

/**
 * Any theme in the shape of a file, for "Exportieren" and "Kopieren".
 *
 * @param name - The shown name; ready-made themes take theirs from the locales.
 */
export function checkedThemeOf({
  theme,
  name,
}: {
  theme: ThemeDefinition;
  name: string;
}): CheckedTheme {
  const dark = theme.dark ?? deriveDarkColors(theme.light ?? STANDARD_COLORS.light);

  return {
    name,
    author: theme.author ?? null,
    light: theme.light,
    dark,
    isStrong: theme.isStrong,
    fineTokens: { light: theme.fineTokens?.light ?? {}, dark: theme.fineTokens?.dark ?? {} },
  };
}
