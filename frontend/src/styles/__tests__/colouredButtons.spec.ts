import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

import { contrastRatio, mixColors } from "@/core/themes/color";
import {
  COLOR_MODE,
  STANDARD_COLORS,
  type ThemeToken,
  type ThemeTokens,
} from "@/core/themes/themeFormat";
import { BUILT_IN_THEMES, themeTokens } from "@/utils/themes/builtInThemes";
import { GOOD_CONTRAST } from "@/utils/themes/contrastChecks";
import { deriveTokens } from "@/utils/themes/tokens";

/**
 * Guard for "Filled buttons" (docs/ui/layout.md → Consistency, Fund 136): `.btn:hover` weighs more
 * than `.btn--primary`, so a filled button turned to the quiet ground under the pointer and kept its
 * light text: unreadable. What is read here is the CSS itself, laid over every theme.
 */
const SRC = join(__dirname, "..", "..");
const BASE_CSS = readFileSync(join(SRC, "styles", "base.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** What a selector of base.css sets, as far as it stands alone or in a list. */
function declared(selector: string): Record<string, string> {
  const rules = [...BASE_CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, selectors = ""]) =>
    selectors.split(",").some((one) => one.trim() === selector),
  );
  return Object.fromEntries(
    rules
      .flatMap(([, , body = ""]) => body.split(";"))
      .map((line) => line.split(/:(.*)/s).map((part) => part.trim()))
      .filter(([name]) => name)
      .map(([name = "", value = ""]) => [name, value]),
  );
}

/** `var(--x)` or `color-mix(in srgb, var(--x) 88%, var(--y))` as a colour of the theme. */
function colorOf(value: string | undefined, tokens: ThemeTokens): string {
  const names = [...(value ?? "").matchAll(/var\((--[\w-]+)\)/g)].map(([, name]) => name);
  const [color, other] = names.map((name) => tokens[name as ThemeToken]);
  if (!color) throw new Error(`No colour of the theme: ${value}`);
  const weight = Number(value?.match(/(\d+)%/)?.[1] ?? 100) / 100;
  return other ? mixColors({ color, other, weight }) : color;
}

const FILLED = [".btn--primary", ".btn--danger"];

const readable = (selector: string, tokens: ThemeTokens): number =>
  contrastRatio(
    colorOf(declared(selector).color, tokens),
    colorOf(declared(selector).background, tokens),
  );

const readyMade = BUILT_IN_THEMES.flatMap((theme) =>
  [COLOR_MODE.light, COLOR_MODE.dark]
    .filter((mode) => theme[mode])
    .map((mode) => ({ name: `${theme.id} (${mode})`, ...themeTokens({ theme, mode }) })),
);

/** Own themes with accents of every kind, also ones that stand badly on their ground. */
const ownThemes = [COLOR_MODE.light, COLOR_MODE.dark].flatMap((mode) =>
  ["#ff0000", "#00ff00", "#0000ff", "#ffff00", "#808080", "#3b6cff", "#000000", "#ffffff"].map(
    (accent) => ({
      name: `${accent} (${mode})`,
      tokens: deriveTokens({ colors: { ...STANDARD_COLORS[mode], accent }, mode, isStrong: false }),
    }),
  ),
);

describe.each(FILLED)("the filled button %s", (selector) => {
  it.each(readyMade)("is well readable in $name, also under the pointer", ({ tokens }) => {
    expect(readable(selector, tokens)).toBeGreaterThanOrEqual(GOOD_CONTRAST.text);
    expect(readable(`${selector}:hover`, tokens)).toBeGreaterThanOrEqual(GOOD_CONTRAST.text);
  });

  it.each(ownThemes)("stays readable in an own theme with $name", ({ tokens }) => {
    expect(readable(`${selector}:hover`, tokens)).toBeGreaterThanOrEqual(GOOD_CONTRAST.accent);
  });

  it("looks different under the pointer", () => {
    expect(declared(`${selector}:hover`).background).not.toBe(declared(selector).background);
  });
});

/** Files with styles of their own. */
function vueFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return vueFiles(path);
    return item.name.endsWith(".vue") ? [path] : [];
  });
}

describe("no filled button of a component's own", () => {
  it("fills a .btn only through the shared classes, which name their :hover", () => {
    const own = vueFiles(SRC).flatMap((file) => {
      const source = readFileSync(file, "utf8");
      const classes = new Set(
        [...source.matchAll(/class="([^"]*)"/g)]
          .map(([, list = ""]) => list.split(/\s+/))
          .filter((list) => list.includes("btn"))
          .flat(),
      );
      const css = source.slice(source.indexOf("<style")).replace(/\/\*[\s\S]*?\*\//g, "");
      return [...css.matchAll(/\.([\w-]+)\s*\{([^}]*)\}/g)]
        .filter(([, name = "", body = ""]) => {
          const ground = body.match(/background(?:-color)?:\s*([^;]+)/)?.[1] ?? "";
          return classes.has(name) && /var\(--(?!surface|sunken|hover|bg)/.test(ground);
        })
        .map(([, name]) => `${relative(SRC, file)}: .${name}`);
    });

    expect(own).toEqual([]);
  });
});
