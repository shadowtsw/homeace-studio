// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import HeadSymbol from "../HeadSymbol.vue";

const COMPONENTS = join(__dirname, "..", "..");
const read = (path: string): string => readFileSync(join(COMPONENTS, path), "utf8");

/** Every detail head; each shows its symbol with the one tile. */
const HEADS = [
  "entries/detail/EntryDetailHeader.vue",
  "entities/EntityDetail.vue",
  "blueprints/BlueprintHeadSymbol.vue",
  "helpers/groups/NewGroupView.vue",
];
/** The tile's box: a second one written out somewhere is a copy that can drift apart. */
const TILE_BOX = /width:\s*46px;\s*height:\s*46px;/;

function vueFilesBelow(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return item.name === "__tests__" ? [] : vueFilesBelow(path);
    return item.name.endsWith(".vue") ? [path] : [];
  });
}

/** The declarations of one rule of the tile's own style (jsdom draws nothing, so the code is read). */
function ruleOf(selector: string): string {
  const style = read("common/HeadSymbol.vue");
  const start = style.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no rule ${selector}`);

  return style.slice(start, style.indexOf("}", start));
}

describe("HeadSymbol: the symbol tile in the head of a detail (0.17.3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("without a colour it is grey and shows the fallback symbol (the head of an entity)", () => {
    const tile = mount(HeadSymbol, { props: { fallback: "mdi-lightbulb-outline" } });

    expect(tile.classes()).toEqual(["head-symbol", "head-symbol--plain"]);
    expect(tile.get(".mdi").classes()).toContain("mdi-lightbulb-outline");
    expect(ruleOf(".head-symbol--plain")).toContain("background: var(--sunken);");
    expect(ruleOf(".head-symbol--plain")).toContain("color: var(--muted);");
  });

  it("a disabled entity is paler: the pale colour comes after the grey one and wins", () => {
    const tile = mount(HeadSymbol, { props: { fallback: "mdi-lightbulb-outline", isPale: true } });
    const style = read("common/HeadSymbol.vue");

    expect(tile.classes()).toEqual(["head-symbol", "head-symbol--plain", "head-symbol--pale"]);
    expect(ruleOf(".head-symbol--pale")).toContain("color: var(--faint);");
    expect(style.indexOf(".head-symbol--pale {")).toBeGreaterThan(
      style.indexOf(".head-symbol--plain {"),
    );
  });

  it("with a colour pair it takes that class and is not grey (an entry, a blueprint)", () => {
    const tile = mount(HeadSymbol, {
      props: { fallback: "mdi-floor-plan", tone: "kind-blueprint" },
    });

    expect(tile.classes()).toEqual(["head-symbol", "kind-blueprint"]);
  });

  it("is 46 px with a 26 px symbol, whatever it shows", () => {
    const box = ruleOf(".head-symbol");

    expect(box).toMatch(TILE_BOX);
    expect(box).toContain("border-radius: 12px;");
    expect(box).toContain("font-size: var(--font-size-26);");
  });

  it("is the one tile of every detail head: no head draws a copy of its own", () => {
    expect(HEADS.filter((head) => !read(head).includes("<HeadSymbol"))).toEqual([]);

    const copies = vueFilesBelow(COMPONENTS)
      .filter((file) => TILE_BOX.test(readFileSync(file, "utf8")))
      .map((file) => relative(COMPONENTS, file).replaceAll("\\", "/"));

    expect(copies).toEqual(["common/HeadSymbol.vue"]);
  });
});
