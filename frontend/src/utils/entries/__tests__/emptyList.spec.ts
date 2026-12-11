import { describe, expect, it } from "vitest";

import type { ListScope } from "@/constants/entries";

import { emptyListReason, everywhereSearch, isListNarrowed, shownCount } from "../emptyList";

/** What the filter tabs would show in "Arbeitszimmer": 35 entries, none of them a scene. */
const counts: Record<ListScope, number> = {
  all: 35,
  automation: 9,
  script: 8,
  scene: 0,
  helper: 18,
  entities: 0,
};
const none: Record<ListScope, number> = {
  all: 0,
  automation: 0,
  script: 0,
  scene: 0,
  helper: 0,
  entities: 0,
};
const inFolder = { isRealCategory: true, isSearching: false };

describe("isListNarrowed", () => {
  it("marks filters that hide entries, but not 'Alle'", () => {
    expect(isListNarrowed(["scene"])).toBe(true);
    expect(isListNarrowed(["automation", "entities"])).toBe(true);
    expect(isListNarrowed(["entities"])).toBe(true);
    expect(isListNarrowed(["all"])).toBe(false);
    expect(isListNarrowed(["all", "entities"])).toBe(false);
  });
});

describe("emptyListReason", () => {
  it("names what a filter hides in a folder that is not empty", () => {
    const filtered = { kind: "filtered", hides: "entries", count: 35 };

    expect(emptyListReason({ scopes: ["scene"], counts, ...inFolder })).toEqual(filtered);
    expect(
      emptyListReason({ scopes: ["scene"], counts, isRealCategory: true, isSearching: true }),
    ).toEqual(filtered);
  });

  it("names entries before entities, since 'Alle zeigen' brings back only entries", () => {
    const withDevices = { ...counts, entities: 87 };

    expect(emptyListReason({ scopes: ["scene"], counts: withDevices, ...inFolder })).toEqual({
      kind: "filtered",
      hides: "entries",
      count: 35,
    });
  });

  it("names hidden entities when no entry is hidden", () => {
    const onlyDevices = { ...none, entities: 87 };

    expect(emptyListReason({ scopes: ["all"], counts: onlyDevices, ...inFolder })).toEqual({
      kind: "filtered",
      hides: "entities",
      count: 87,
    });
  });

  it("keeps the old texts when nothing is hidden", () => {
    expect(emptyListReason({ scopes: ["scene"], counts: none, ...inFolder })).toEqual({
      kind: "emptyFolder",
    });
    expect(emptyListReason({ scopes: ["all"], counts: none, ...inFolder })).toEqual({
      kind: "emptyFolder",
    });
    expect(
      emptyListReason({ scopes: ["all"], counts: none, isRealCategory: false, isSearching: false }),
    ).toEqual({ kind: "nothing" });
  });
});

describe("emptyListReason: a search without hits (0.16.3)", () => {
  it("says so in a folder and in „Alle Einträge“, with „Suche löschen“", () => {
    const searching = { scopes: ["all"] as ListScope[], counts: none, isSearching: true };

    expect(emptyListReason({ ...searching, isRealCategory: true })).toEqual({ kind: "noHits" });
    expect(emptyListReason({ ...searching, isRealCategory: false })).toEqual({ kind: "noHits" });
  });

  it("a filter that hides hits keeps its own case and button", () => {
    expect(
      emptyListReason({ scopes: ["scene"], counts, isRealCategory: true, isSearching: true }),
    ).toEqual({
      kind: "filtered",
      hides: "entries",
      count: 35,
    });
  });
});

describe("shownCount: what the list would show with these filters", () => {
  it("all entries, or the chosen kinds, plus entities when chosen", () => {
    const elsewhere = { ...counts, entities: 4 };

    expect(shownCount({ scopes: ["all"], counts: elsewhere })).toBe(35);
    expect(shownCount({ scopes: ["automation", "script"], counts: elsewhere })).toBe(17);
    expect(shownCount({ scopes: ["scene", "entities"], counts: elsewhere })).toBe(4);
    expect(shownCount({ scopes: ["all", "entities"], counts: elsewhere })).toBe(39);
  });
});

describe("everywhereSearch: what „Überall suchen“ brings from „Alle Einträge“ (0.16.4)", () => {
  it("hits in the chosen filters: the filters stay", () => {
    expect(everywhereSearch({ scopes: ["automation"], counts })).toEqual({
      kind: "same",
      count: 9,
    });
  });

  it("hits only in other filters: widens to them", () => {
    expect(everywhereSearch({ scopes: ["scene"], counts })).toEqual({
      kind: "wider",
      scopes: ["all"],
      entries: 35,
      entities: 0,
    });
    expect(everywhereSearch({ scopes: ["all"], counts: { ...none, entities: 3 } })).toEqual({
      kind: "wider",
      scopes: ["all", "entities"],
      entries: 0,
      entities: 3,
    });
    expect(everywhereSearch({ scopes: ["scene", "entities"], counts })).toEqual({
      kind: "wider",
      scopes: ["entities", "all"],
      entries: 35,
      entities: 0,
    });
  });

  it("nothing elsewhere either: null", () => {
    expect(everywhereSearch({ scopes: ["scene"], counts: none })).toBeNull();
    expect(everywhereSearch({ scopes: ["scene", "entities"], counts: none })).toBeNull();
  });

  it("the number in the button is exactly what the list shows after the click", () => {
    const kinds: ListScope[][] = [
      ["all"],
      ["scene"],
      ["automation", "script"],
      ["entities"],
      ["scene", "entities"],
      ["all", "entities"],
    ];
    const elsewheres = [
      counts,
      { ...counts, entities: 4 },
      { ...none, entities: 2 },
      { ...none, all: 1, helper: 1 },
      { ...none, all: 3, scene: 3, entities: 5 },
    ];
    for (const scopes of kinds) {
      for (const elsewhere of elsewheres) {
        const found = everywhereSearch({ scopes, counts: elsewhere });
        if (found?.kind !== "wider") continue;
        expect(shownCount({ scopes: found.scopes, counts: elsewhere })).toBe(
          found.entries + found.entities,
        );
      }
    }
  });
});
