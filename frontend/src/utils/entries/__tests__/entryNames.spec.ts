import { describe, expect, it } from "vitest";

import type { EntityOption } from "@/types/editor";
import { withEntryNames } from "@/utils/entries/entryNames";

const entity = (entityId: string, name: string, shortName = name): EntityOption =>
  ({ entityId, name, shortName }) as EntityOption;

describe("withEntryNames (finding 10)", () => {
  it("gives an entry the name the list has; the short name follows when it was the whole name", () => {
    const named = withEntryNames(
      [
        entity("script.a", "Licht dunkel (Kopie)"),
        entity("sensor.b", "Küche Batterie", "Batterie"),
      ],
      [
        { entityId: "script.a", name: "Licht hell" },
        { entityId: "sensor.b", name: "Küche Akku" },
      ],
    );

    expect(named.map(({ name, shortName }) => [name, shortName])).toEqual([
      ["Licht hell", "Licht hell"],
      ["Küche Akku", "Batterie"],
    ]);
  });

  it("answers the same list when every name fits, and ignores entries without a name", () => {
    const entities = [entity("script.a", "Licht hell"), entity("light.c", "Decke")];

    expect(withEntryNames(entities, [{ entityId: "script.a", name: "Licht hell" }])).toBe(entities);
    expect(withEntryNames(entities, [{ entityId: "script.a", name: "" }])).toBe(entities);
  });
});
