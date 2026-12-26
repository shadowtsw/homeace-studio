import { describe, expect, it } from "vitest";

import { targetNameList } from "@/utils/blueprints/targetValue";

import type { Context } from "../toDisplayFlow/context";
import { entityChip } from "../toDisplayFlow/targetChips";

/**
 * Session 140, owner 22.12. (B3): HA's `all` and `none` read "Alle Entitäten" and "Keine Entität"
 * in the picker since Session 139 (Fund 64); the chip and the tiles said the raw word beside it.
 */
const matchWords = { all: "Alle Entitäten", none: "Keine Entität" };
const contextWith = (words?: typeof matchWords) =>
  ({
    names: { "light.flur": "Licht Flur", all: "Bereich namens all" },
    texts: { entity: "Entität", matchWords: words },
  }) as unknown as Context;

const chipOf = (value: unknown, words?: typeof matchWords) =>
  entityChip({
    value,
    path: ["actions", 0, "target", "entity_id"],
    domains: [],
    isMultiple: true,
    isRemovable: true,
    context: contextWith(words),
  });

describe("all and none on a chip and a tile, in the picker's words", () => {
  it("names them on the chip of a target", () => {
    expect(chipOf("all", matchWords).text).toBe("Alle Entitäten");
    expect(chipOf(["none"], matchWords).text).toBe("Keine Entität");
    expect(chipOf("light.flur", matchWords).text).toBe("Licht Flur");
  });

  it("keeps the word as it is without the texts", () => {
    expect(chipOf("all").text).toBe("Bereich namens all");
  });

  it("names them on a tile, never an area that is called so", () => {
    const words = { names: { all: "Bereich namens all" }, targetNames: { floors: {}, labels: {} } };

    expect(targetNameList({ value: { entity_id: "all" }, ...words, matchWords })).toEqual([
      "Alle Entitäten",
    ]);
    expect(targetNameList({ value: { area_id: "all" }, ...words, matchWords })).toEqual([
      "Bereich namens all",
    ]);
  });
});
