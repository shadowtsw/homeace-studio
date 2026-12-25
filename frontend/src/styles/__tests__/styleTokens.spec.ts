import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard for the style tokens (styles/tokens.css, regions "Font sizes" and "Layers"): a font size
 * and a layer across the app are named once and taken from there, so the sizes in use can be seen
 * and changed in one place. A free pixel size in a component would scatter them again. Inside one
 * component a z-index up to 9 only orders its own parts and stays a plain number.
 */
const SRC = join(__dirname, "..", "..");
const TOKENS_FILE = join(SRC, "styles", "tokens.css");
const TOKENS = readFileSync(TOKENS_FILE, "utf8");
const LOCAL_LAYER_MAX = 9;

function styleFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return styleFiles(path);
    return /\.(vue|css)$/.test(item.name) && path !== TOKENS_FILE ? [path] : [];
  });
}

/** The styles of a file: all of a .css file, a .vue file from its first <style>. */
function stylesOf(path: string): string {
  const text = readFileSync(path, "utf8");
  if (path.endsWith(".css")) return text;

  const start = text.search(/^<style\b/m);
  return start < 0 ? "" : text.slice(start);
}

const STYLES = styleFiles(SRC).map((path) => ({
  file: relative(SRC, path).replaceAll("\\", "/"),
  css: stylesOf(path),
}));

/** Every match in the styles, as "file: match". */
function found(pattern: RegExp): string[] {
  return STYLES.flatMap(({ file, css }) =>
    [...css.matchAll(pattern)].map((match) => `${file}: ${match[0].trim()}`),
  );
}

describe("styles take sizes, radii and layers from the tokens", () => {
  it("no font size in free pixels", () => {
    expect(found(/(?<![\w-])font-size:\s*\d+(?:\.\d+)?px/g)).toEqual([]);
    expect(found(/(?<![\w-])font:[^;\n]*\d+(?:\.\d+)?px[^;\n]*/g)).toEqual([]);
  });

  it("no radius that has a token written as its number", () => {
    expect(found(/(?<![\w-])border-radius:\s*(?:7|10|14)px\s*;/g)).toEqual([]);
  });

  it("a z-index is a layer token, or a plain number up to 9 inside one component", () => {
    const isAllowed = (value: string): boolean =>
      /^var\(--layer-\d+\)$/.test(value) ||
      (/^-?\d+$/.test(value) && Number(value) <= LOCAL_LAYER_MAX);
    const others = STYLES.flatMap(({ file, css }) =>
      [...css.matchAll(/(?<![\w-])z-index:\s*([^;\n]+)/g)]
        .filter((match) => !isAllowed((match[1] ?? "").trim()))
        .map((match) => `${file}: ${match[0].trim()}`),
    );

    expect(others).toEqual([]);
  });

  it("every size and layer token a style names stands in tokens.css", () => {
    const missing = found(/var\(--(?:font-size|layer|radius)-[a-z0-9-]+/g).filter((use) => {
      const name = use.slice(use.indexOf("var(") + "var(".length);
      return !TOKENS.includes(`${name}:`);
    });

    expect(missing).toEqual([]);
  });
});

describe("the tokens are what their names say", () => {
  it("a font size token holds the pixels of its name", () => {
    const sizes = [...TOKENS.matchAll(/--font-size-([\d-]+):\s*([^;]+);/g)];

    expect(sizes.length).toBeGreaterThan(0);
    for (const [, name = "", value] of sizes) {
      expect(value, `--font-size-${name}`).toBe(`${name.replace("-", ".")}px`);
    }
  });

  it("a layer token holds the number of its name", () => {
    const layers = [...TOKENS.matchAll(/--layer-(\d+):\s*([^;]+);/g)];

    expect(layers.length).toBeGreaterThan(0);
    for (const [, name, value] of layers) expect(value, `--layer-${name}`).toBe(name);
  });
});
