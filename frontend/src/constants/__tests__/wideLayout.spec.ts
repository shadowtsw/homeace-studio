import { describe, expect, it } from "vitest";

import { WIDE_LAYOUT_FROM } from "../layout";

/** Every component's source, to read its container queries (CSS cannot read the constant). */
const sources = import.meta.glob<string>("/src/**/*.vue", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** The containers of the "Wide screens" rule (docs/ui/layout.md → Consistency). */
const WIDE_CONTAINERS = [
  "blueprint-import",
  "blueprint-users",
  "card-columns",
  "checkup-card",
  "form-section",
  "version-row",
];

const WIDE_QUERY = /@container\s+([\w-]+)\s*\(\s*min-width:\s*(\d+)px\s*\)/g;

function wideQueries(): { file: string; name: string; width: number }[] {
  return Object.entries(sources).flatMap(([file, source]) =>
    [...source.matchAll(WIDE_QUERY)]
      .filter(([, name]) => WIDE_CONTAINERS.includes(name ?? ""))
      .map(([, name, width]) => ({ file, name: name ?? "", width: Number(width) })),
  );
}

describe("wide screens", () => {
  it("starts every wide layout at the same width", () => {
    const off = wideQueries().filter((query) => query.width !== WIDE_LAYOUT_FROM);

    expect(off).toEqual([]);
  });

  it("still has a wide stage for every container of the rule", () => {
    const names = new Set(wideQueries().map((query) => query.name));

    expect([...names].sort()).toEqual(WIDE_CONTAINERS);
  });
});
