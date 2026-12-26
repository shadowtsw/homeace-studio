import { contrastRatio, mixColors } from "@/core/themes/color";
import type { ThemeTokens } from "@/core/themes/themeFormat";

/**
 * How far a hovered row stands out from the ground it sits on (owner, 05.12.: "der hover marker ist
 * etwas unscheinbar"). Before, dark Standard had about 1.06 : 1.
 */
export const HOVER_CONTRAST = 1.3;
/** The grounds clickable rows sit on: lists, details, menus, the settings window. */
export const HOVER_GROUNDS = ["--bg", "--surface", "--surface-2", "--sunken"] as const;
const HOVER_ALPHA_STEP = 0.01;

type HoverBase = Pick<ThemeTokens, "--fg" | (typeof HOVER_GROUNDS)[number]>;

/** A see-through colour laid over a ground, as the browser paints it. */
export function laidOn({ text, alpha, ground }: { text: string; alpha: number; ground: string }) {
  return mixColors({ color: text, other: ground, weight: alpha });
}

/** The text colour and share of a `--hover` value. */
export function parseHover(hover: string): { text: string; alpha: number } | null {
  const match = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(hover);
  if (!match) return null;

  const hex = match
    .slice(1, 4)
    .map((channel) => Number(channel).toString(16).padStart(2, "0"))
    .join("");
  return { text: `#${hex}`, alpha: Number(match[4]) };
}

/**
 * `--hover`: the theme's text, see-through, so one value works on every ground. Just as strong as it
 * takes to reach HOVER_CONTRAST on each ground (dark themes get lighter rows, light ones darker).
 */
export function hoverOf(tokens: HoverBase): string {
  const text = tokens["--fg"];
  const grounds = HOVER_GROUNDS.map((ground) => tokens[ground]);
  const standsOut = (alpha: number): boolean =>
    grounds.every(
      (ground) => contrastRatio(laidOn({ text, alpha, ground }), ground) >= HOVER_CONTRAST,
    );
  let alpha = HOVER_ALPHA_STEP;
  while (alpha < 1 && !standsOut(alpha)) alpha = Math.round((alpha + HOVER_ALPHA_STEP) * 100) / 100;

  const [red, green, blue] = [1, 3, 5].map((start) =>
    Number.parseInt(text.slice(start, start + 2), 16),
  );
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}
