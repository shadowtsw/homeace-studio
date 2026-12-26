import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard for the rule "Row under the pointer" (docs/ui/layout.md): selection keeps its own look and
 * wins over the hover. In scoped styles every selector gets an attribute, so `.row:hover` weighs
 * one part more than `.row--active`, and the order in the file does not help: a state that sets its
 * own background must also name its :hover (`.row--active, .row--active:hover { … }`). Otherwise a
 * ticked row, the open row or the folder a drag is over turns grey under the pointer (review T3).
 */
const COMPONENTS = join(__dirname, "..", "..", "components");

function vueFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return vueFiles(path);
    return item.name.endsWith(".vue") ? [path] : [];
  });
}

type Rule = { selectors: string[]; body: string };

/** The rules of the scoped style block, without comments. */
function scopedRules(source: string): Rule[] {
  const start = source.indexOf("<style scoped>");
  if (start < 0) return [];

  const css = source.slice(start).replace(/\/\*[\s\S]*?\*\//g, "");
  return [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].map(([, selectors = "", body = ""]) => ({
    selectors: selectors.split(",").map((selector) => selector.trim()),
    body,
  }));
}

/** States of `base` (`.base--x`) that paint a background without saying so for :hover too. */
function statesUnderHover(rules: Rule[], base: string): string[] {
  const plain = new Set<string>();
  const hovered = new Set<string>();
  const state = new RegExp(`^\\.${base}--([\\w-]+)(:hover)?$`);
  for (const { selectors, body } of rules) {
    if (!/background/.test(body)) continue;
    for (const selector of selectors) {
      const [, name, hover] = selector.match(state) ?? [];
      if (name) (hover ? hovered : plain).add(name);
    }
  }
  return [...plain].filter((name) => !hovered.has(name));
}

describe("selection wins over the hover", () => {
  it("every state with its own background on a row with the shared hover names :hover too", () => {
    const missing = vueFiles(COMPONENTS).flatMap((file) => {
      const rules = scopedRules(readFileSync(file, "utf8"));
      const bases = new Set(
        rules
          .filter(({ body }) => /background:\s*var\(--hover\)/.test(body))
          .flatMap(({ selectors }) => selectors)
          .map((selector) => selector.match(/^\.([\w-]+):hover$/)?.[1])
          .filter((base): base is string => base !== undefined),
      );
      return [...bases].flatMap((base) =>
        statesUnderHover(rules, base).map(
          (name) => `${relative(COMPONENTS, file)}: .${base}--${name}`,
        ),
      );
    });

    expect(missing).toEqual([]);
  });

  it("a chosen chip keeps its text colour under the pointer (Fund 32)", () => {
    // `.chip:hover { color }` weighs more than `.chip--on { color }`: the filled pill turned its
    // text to the colour of its own ground. The state names its :hover too.
    const missing = vueFiles(COMPONENTS).flatMap((file) => {
      const rules = scopedRules(readFileSync(file, "utf8"));
      const colorOf = (selector: string): string | undefined =>
        rules
          .filter(({ selectors }) => selectors.includes(selector))
          .map(({ body }) => body.match(/(?:^|[;\s])color:\s*([^;]+)/)?.[1]?.trim())
          .find((value) => value !== undefined);
      const bases = rules
        .filter(({ body }) => /(^|[;\s])color:/.test(body))
        .flatMap(({ selectors }) => selectors)
        .map((selector) => selector.match(/^\.([\w-]+):hover$/)?.[1])
        .filter((base): base is string => base !== undefined);
      return [...new Set(bases)]
        .filter((base) => {
          const on = colorOf(`.${base}--on`);
          // Same colour as the hover: nothing to lose. A different one needs its own :hover.
          return on !== undefined && on !== colorOf(`.${base}:hover`);
        })
        .filter((base) => colorOf(`.${base}--on:hover`) === undefined)
        .map((base) => `${relative(COMPONENTS, file)}: .${base}--on`);
    });

    expect(missing).toEqual([]);
  });
});
