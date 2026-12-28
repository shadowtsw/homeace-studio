import { describe, expect, it } from "vitest";

import { readLiveMessage, staleAfter } from "../liveMessage";

const after = (message: object) => staleAfter(readLiveMessage(JSON.stringify(message)));

describe("staleAfter: what a live message makes old of what was remembered", () => {
  it("a change that names its entries: those, and the dependencies of all (U66)", () => {
    expect(after({ type: "changed", ids: ["automation.a", "light.b"] })).toEqual([
      { entityIds: ["automation.a", "light.b"] },
      { kinds: ["dependencies"] },
    ]);
  });

  it("only switched: nothing but the runs of those entries", () => {
    expect(after({ type: "changed", ids: ["script.a"], isSwitchOnly: true })).toEqual([
      { kinds: ["runs"], entityIds: ["script.a"] },
    ]);
  });

  it("a run: the runs of that entry", () => {
    expect(after({ type: "run", entityId: "automation.a" })).toEqual([
      { kinds: ["runs"], entityIds: ["automation.a"] },
    ]);
  });

  it.each([
    ["a change that names nothing", { type: "changed", ids: null }],
    ["a change of an older HomeAce", { type: "changed", seq: 4 }],
    ["an event that was too large to read", { type: "skipped" }],
    ["a run without its entry", { type: "run" }],
    ["a type nobody knows here", { type: "news" }],
  ])("%s: everything", (_name, message) => {
    expect(after(message)).toEqual([{}]);
  });

  it("an unreadable message: everything", () => {
    expect(staleAfter(readLiveMessage("{"))).toEqual([{}]);
    expect(staleAfter(readLiveMessage(null))).toEqual([{}]);
  });

  it("the members of a group: the dependencies", () => {
    expect(after({ type: "groups" })).toEqual([{ kinds: ["dependencies"] }]);
  });

  it("new values: nothing, none of the five shows them", () => {
    expect(after({ type: "states", states: [] })).toEqual([]);
  });
});
