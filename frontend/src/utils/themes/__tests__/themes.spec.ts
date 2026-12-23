import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  BUILT_IN_THEMES,
  STANDARD_THEME,
  modeOfTheme,
  themeTokens,
  type ThemeDefinition,
} from "@/utils/themes/builtInThemes";
import { contrastRatio, isHexColor } from "@/core/themes/color";
import {
  COLOR_MODE,
  STANDARD_COLORS,
  THEME_TOKENS,
  type ColorMode,
} from "@/core/themes/themeFormat";
import { HA_THEME_ID } from "@/utils/themes/haTheme";
import { HOVER_CONTRAST, HOVER_GROUNDS, laidOn, parseHover } from "@/utils/themes/hover";
import { STANDARD_TOKENS } from "@/utils/themes/standardTokens";
import { deriveTokens, pairsBelowFloor } from "@/utils/themes/tokens";

const TOKENS_CSS = readFileSync(join(__dirname, "..", "..", "..", "styles", "tokens.css"), "utf8");
const DARK_BLOCK_START = "@media (prefers-color-scheme: dark)";
/** Good reading contrast for text (WCAG AA); the floor itself is lower. */
const TEXT_CONTRAST = 4.5;
/** Tokens that are no single colour. */
const NOT_A_COLOR = new Set(["--scrim", "--shadow", "--hover"]);

function cssValues(block: string): Record<string, string> {
  const declarations = [...block.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)];
  return Object.fromEntries(declarations.map((match) => [match[1], match[2]?.trim()]));
}

/** Every version a theme has, as [theme, mode]. */
function versions(): [ThemeDefinition, ColorMode][] {
  return BUILT_IN_THEMES.flatMap((theme) => {
    const modes = [COLOR_MODE.light, COLOR_MODE.dark].filter((mode) => theme[mode]);
    return modes.map((mode): [ThemeDefinition, ColorMode] => [theme, mode]);
  });
}

describe("theme Standard", () => {
  it("has the values of styles/tokens.css, so the first paint and the app agree", () => {
    const [lightBlock = "", darkBlock = ""] = TOKENS_CSS.split(DARK_BLOCK_START);
    const lightCss = cssValues(lightBlock);
    const darkCss = cssValues(darkBlock);

    for (const token of THEME_TOKENS) {
      expect(lightCss[token], `light ${token}`).toBe(STANDARD_TOKENS.light[token]);
      expect(darkCss[token], `dark ${token}`).toBe(STANDARD_TOKENS.dark[token]);
    }
  });

  it("is returned value for value, not derived", () => {
    expect(themeTokens({ theme: STANDARD_THEME, mode: "dark" }).tokens).toBe(STANDARD_TOKENS.dark);
  });
});

describe("ready-made themes", () => {
  it.each(versions().map(([theme, mode]) => [theme.id, mode, theme] as const))(
    "%s (%s): every pair above the floor, text well readable",
    (_id, mode, theme) => {
      const { tokens, droppedTokens } = themeTokens({ theme, mode });

      expect(pairsBelowFloor(tokens)).toEqual([]);
      expect(droppedTokens).toEqual([]);
      expect(contrastRatio(tokens["--fg"], tokens["--bg"])).toBeGreaterThanOrEqual(TEXT_CONTRAST);
      expect(contrastRatio(tokens["--fg"], tokens["--surface"])).toBeGreaterThanOrEqual(
        TEXT_CONTRAST,
      );
    },
  );

  it("set every token, colours only as #rrggbb", () => {
    for (const [theme, mode] of versions()) {
      const { tokens } = themeTokens({ theme, mode });
      const badColors = THEME_TOKENS.filter(
        (token) => !NOT_A_COLOR.has(token) && !isHexColor(tokens[token]),
      );

      expect(badColors, `${theme.id} ${mode}`).toEqual([]);
    }
  });

  it("keep Wenn, Und nur wenn and Dann apart from the accent (Wald: green accent, blue Dann)", () => {
    const forest = BUILT_IN_THEMES.find((theme) => theme.id === "forest");
    if (!forest) throw new Error("theme forest is missing");
    const { tokens } = themeTokens({ theme: forest, mode: "light" });

    expect(tokens["--flow-then"]).not.toBe(tokens["--accent"]);
    expect(tokens["--kind-automation"]).toBe(tokens["--flow-when"]);
    expect(tokens["--kind-helper"]).toBe(tokens["--flow-if"]);
  });

  it("all show blueprints in Standard's green, readable on its soft ground", () => {
    for (const [theme, mode] of versions()) {
      const { tokens } = themeTokens({ theme, mode });
      const standard = STANDARD_TOKENS[mode];

      expect(tokens["--kind-blueprint"], `${theme.id} ${mode}`).toBe(standard["--kind-blueprint"]);
      expect(tokens["--kind-blueprint-soft"], `${theme.id} ${mode}`).toBe(
        standard["--kind-blueprint-soft"],
      );
      expect(
        contrastRatio(tokens["--kind-blueprint"], tokens["--kind-blueprint-soft"]),
      ).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    }
    expect(STANDARD_TOKENS.light["--kind-blueprint"]).toBe("#34691a");
    expect(STANDARD_TOKENS.light["--kind-blueprint-soft"]).toBe("#e4f1da");
    expect(STANDARD_TOKENS.dark["--kind-blueprint"]).toBe("#9ccf6b");
    expect(STANDARD_TOKENS.dark["--kind-blueprint-soft"]).toBe("#1f2e14");
  });

  it("show the version they have: Mitternacht is dark only", () => {
    const midnight = BUILT_IN_THEMES.find((theme) => theme.id === "midnight");
    if (!midnight) throw new Error("theme midnight is missing");

    expect(modeOfTheme({ theme: midnight, wanted: "light" })).toBe("dark");
    expect(modeOfTheme({ theme: STANDARD_THEME, wanted: "light" })).toBe("light");
  });
});

/** Each flow colour with the text colour of its filled label. */
const FLOW_LABELS = [
  ["--flow-when", "--on-flow-when"],
  ["--flow-if", "--on-flow-if"],
  ["--flow-then", "--on-flow-then"],
] as const;

describe("text on the filled flow labels (--on-flow-*)", () => {
  it("Standard keeps its labels: the same colour as on the accent", () => {
    for (const [, label] of FLOW_LABELS) {
      expect(STANDARD_TOKENS.light[label]).toBe(STANDARD_TOKENS.light["--on-accent"]);
      expect(STANDARD_TOKENS.dark[label]).toBe(STANDARD_TOKENS.dark["--on-accent"]);
    }
  });

  it("light flow colours with a dark accent get dark label text, not the accent's white", () => {
    const tokens = deriveTokens({
      colors: {
        background: "#f4f5f7",
        surface: "#ffffff",
        text: "#1f2328",
        accent: "#1a1a6e",
        flowWhen: "#f5c58a",
        flowIf: "#9fe0d6",
        flowThen: "#b9c6ff",
      },
      mode: "light",
      isStrong: false,
    });

    expect(tokens["--on-accent"]).toBe("#ffffff");
    for (const [flow, label] of FLOW_LABELS) {
      expect(tokens[label]).toBe("#0e1117");
      expect(contrastRatio(tokens[label], tokens[flow])).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    }
  });

  it("reads well on each label, however far apart the flow colours are", () => {
    const grounds = ["#ffffff", "#7a7a7a", "#1b1b1b"];
    const flows = ["#fff3c4", "#888888", "#3451d1", "#0a0a0a"];
    for (const surface of grounds) {
      for (const flowWhen of flows) {
        for (const flowThen of flows) {
          const mode = surface === "#ffffff" ? "light" : "dark";
          const colors = { background: surface, surface, text: "#808080", accent: "#808080" };
          const tokens = deriveTokens({
            colors: { ...colors, flowWhen, flowIf: "#808080", flowThen },
            mode,
            isStrong: false,
          });
          const failing = FLOW_LABELS.filter(
            ([flow, label]) => contrastRatio(tokens[label], tokens[flow]) < TEXT_CONTRAST - 0.5,
          );

          expect(failing, `${surface} ${flowWhen} ${flowThen}`).toEqual([]);
          expect(pairsBelowFloor(tokens).filter((pair) => pair.startsWith("--on-flow"))).toEqual(
            [],
          );
        }
      }
    }
  });
});

/** How far `--hover` stands out on its weakest ground. */
function weakestHover(tokens: ReturnType<typeof deriveTokens>): number {
  const hover = parseHover(tokens["--hover"]);
  if (!hover) throw new Error(`no hover: ${tokens["--hover"]}`);

  return Math.min(
    ...HOVER_GROUNDS.map((ground) =>
      contrastRatio(laidOn({ ...hover, ground: tokens[ground] }), tokens[ground]),
    ),
  );
}

/** Colours like HA's own default themes and odd own ones: the hover must stand out on all. */
const OTHER_COLORS = [
  { background: "#fafafa", surface: "#ffffff", text: "#212121", mode: "light" },
  { background: "#111111", surface: "#1c1c1c", text: "#e1e1e1", mode: "dark" },
  { background: "#7a7a7a", surface: "#8a8a8a", text: "#000000", mode: "light" },
  { background: "#000000", surface: "#000000", text: "#5a5a5a", mode: "dark" },
  { background: "#ffffff", surface: "#ffffff", text: "#9a9a9a", mode: "light" },
] as const;

describe("hover of clickable rows (--hover, owner 05.12.: „etwas unscheinbar“)", () => {
  it.each(versions().map(([theme, mode]) => [theme.id, mode, theme] as const))(
    "%s (%s): stands out on every ground by at least 1.3 : 1",
    (_id, mode, theme) => {
      const { tokens } = themeTokens({ theme, mode });

      expect(weakestHover(tokens)).toBeGreaterThanOrEqual(HOVER_CONTRAST);
    },
  );

  it.each(OTHER_COLORS)("HA-like and own colours ($background on $mode) as well", (colors) => {
    const tokens = deriveTokens({
      colors: { ...STANDARD_COLORS[colors.mode], ...colors },
      mode: colors.mode,
      isStrong: false,
    });

    expect(weakestHover(tokens)).toBeGreaterThanOrEqual(HOVER_CONTRAST);
  });

  it("follows the text after fine-tuned values", () => {
    const fjord = BUILT_IN_THEMES.find((theme) => theme.id === "fjord");
    if (!fjord) throw new Error("theme fjord is missing");
    const tuned = { ...fjord, fineTokens: { dark: { "--surface": "#2a3440" } } };

    expect(weakestHover(themeTokens({ theme: tuned, mode: "dark" }).tokens)).toBeGreaterThanOrEqual(
      HOVER_CONTRAST,
    );
  });

  it("stays apart from an open row (surface and frame) on the list's ground", () => {
    for (const [theme, mode] of versions()) {
      const { tokens } = themeTokens({ theme, mode });
      const hover = parseHover(tokens["--hover"]);
      if (!hover) throw new Error("no hover");
      const hovered = laidOn({ ...hover, ground: tokens["--bg"] });

      expect(
        contrastRatio(hovered, tokens["--surface"]),
        `${theme.id} ${mode}`,
      ).toBeGreaterThanOrEqual(1.1);
    }
  });
});

describe("raised ground of the chip editor (--surface-raised, owner 07.12.)", () => {
  it.each(versions().map(([theme, mode]) => [theme.id, mode, theme] as const))(
    "%s (%s): white stays white in light, lighter than the card in dark, rows still stand out",
    (_id, mode, theme) => {
      const { tokens } = themeTokens({ theme, mode });
      const raised = tokens["--surface-raised"];
      const hover = parseHover(tokens["--hover"]);
      if (!hover) throw new Error("no hover");

      // Light: the same as the card (1 : 1); dark: lighter, it stands out
      const standsOut = contrastRatio(raised, tokens["--surface"]);
      const expected = mode === COLOR_MODE.light ? [1, 1] : [1.1, Infinity];

      expect(standsOut).toBeGreaterThanOrEqual(expected[0] ?? 0);
      expect(standsOut).toBeLessThanOrEqual(expected[1] ?? 0);
      expect(contrastRatio(tokens["--fg"], raised)).toBeGreaterThanOrEqual(TEXT_CONTRAST);
      expect(contrastRatio(laidOn({ ...hover, ground: raised }), raised)).toBeGreaterThanOrEqual(
        HOVER_CONTRAST,
      );
    },
  );

  it.each(OTHER_COLORS)(
    "keeps the floor with HA-like and own colours ($background on $mode)",
    (colors) => {
      const tokens = deriveTokens({
        colors: { ...STANDARD_COLORS[colors.mode], ...colors },
        mode: colors.mode,
        isStrong: false,
      });

      expect(pairsBelowFloor(tokens)).toEqual([]);
    },
  );
});

describe("fine-tuned values", () => {
  const fjord = BUILT_IN_THEMES.find((theme) => theme.id === "fjord");

  it("are laid on top where they keep the floor", () => {
    if (!fjord) throw new Error("theme fjord is missing");
    const tuned = { ...fjord, fineTokens: { dark: { "--line": "#334455" } } };

    expect(themeTokens({ theme: tuned, mode: "dark" }).tokens["--line"]).toBe("#334455");
  });

  it("are dropped where they would make text unreadable (found in the dummy: --bg white in dark)", () => {
    if (!fjord) throw new Error("theme fjord is missing");
    const tuned = { ...fjord, fineTokens: { dark: { "--bg": "#ffffff" } } };
    const { tokens, droppedTokens } = themeTokens({ theme: tuned, mode: "dark" });

    expect(droppedTokens).toEqual(["--bg"]);
    expect(tokens["--bg"]).not.toBe("#ffffff");
    expect(pairsBelowFloor(tokens)).toEqual([]);
  });

  it("count per version: a dark value leaves the light version alone", () => {
    if (!fjord) throw new Error("theme fjord is missing");
    const tuned = { ...fjord, fineTokens: { dark: { "--line": "#334455" } } };

    expect(themeTokens({ theme: tuned, mode: "light" }).tokens["--line"]).not.toBe("#334455");
  });
});

describe("blueprint colours of own themes and „Wie mein HA“ (--kind-blueprint)", () => {
  const fjord = BUILT_IN_THEMES.find((theme) => theme.id === "fjord");

  it("take the green of „in Ordnung“: a theme has no colour for blueprints among its seven", () => {
    if (!fjord) throw new Error("theme fjord is missing");
    // The same colours as Fjord, but an own theme (a copy) and HA's
    for (const id of ["own-0123456789ab", HA_THEME_ID]) {
      for (const mode of [COLOR_MODE.light, COLOR_MODE.dark]) {
        const { tokens } = themeTokens({ theme: { ...fjord, id }, mode });

        expect(tokens["--kind-blueprint"], `${id} ${mode}`).toBe(tokens["--ok"]);
        expect(tokens["--kind-blueprint"]).not.toBe(STANDARD_TOKENS[mode]["--kind-blueprint"]);
        expect(tokens["--kind-blueprint-soft"]).not.toBe(tokens["--surface"]);
        expect(pairsBelowFloor(tokens)).toEqual([]);
      }
    }
  });

  it("can be fine-tuned by an own theme; a value below the floor is dropped", () => {
    if (!fjord) throw new Error("theme fjord is missing");
    const own = { ...fjord, id: "own-0123456789ab" };
    const tuned = { ...own, fineTokens: { light: { "--kind-blueprint": "#34691a" } } };
    const unreadable = { ...own, fineTokens: { light: { "--kind-blueprint": "#ffffff" } } };

    expect(themeTokens({ theme: tuned, mode: "light" }).tokens["--kind-blueprint"]).toBe("#34691a");
    expect(themeTokens({ theme: unreadable, mode: "light" }).droppedTokens).toEqual([
      "--kind-blueprint",
    ]);
  });
});
