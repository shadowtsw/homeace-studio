import { describe, expect, it } from "vitest";

import { copyIn, dropFrom, isSameConfig, keepIn, moveIn, type Draft } from "../drafts";

type Settings = { state: string };

describe("keepIn", () => {
  it("keeps changed edits with what HA had as the base", () => {
    const drafts = keepIn<Settings>(
      {},
      {
        entityId: "sensor.a",
        saved: { state: "{{ 1 }}" },
        value: { state: "{{ 2 }}" },
      },
    );

    expect(drafts).toEqual({
      "sensor.a": { base: { state: "{{ 1 }}" }, value: { state: "{{ 2 }}" } },
    });
  });

  it("keeps the first base while the user keeps editing", () => {
    const first = keepIn<Settings>(
      {},
      {
        entityId: "sensor.a",
        saved: { state: "old" },
        value: { state: "one" },
      },
    );
    const second = keepIn(first, {
      entityId: "sensor.a",
      saved: { state: "changed in HA" },
      value: { state: "two" },
    });

    expect(second["sensor.a"]).toEqual({ base: { state: "old" }, value: { state: "two" } });
  });

  it("keeps nothing once the edits match HA again, and leaves other entries alone", () => {
    const other: Draft<Settings> = { base: { state: "x" }, value: { state: "y" } };
    const drafts = keepIn<Settings>(
      { "sensor.a": { base: { state: "a" }, value: { state: "b" } }, "sensor.b": other },
      { entityId: "sensor.a", saved: { state: "a" }, value: { state: "a" } },
    );

    expect(drafts).toEqual({ "sensor.b": other });
  });

  it("stores copies, not the caller's objects", () => {
    const value = { state: "new" };
    const drafts = keepIn<Settings>({}, { entityId: "sensor.a", saved: { state: "old" }, value });
    value.state = "changed later";

    expect(drafts["sensor.a"]?.value).toEqual({ state: "new" });
  });
});

describe("isSameConfig", () => {
  it("does not count the order of keys, at any depth", () => {
    const first = { alias: "A", actions: [{ delay: 1, alias: "wait" }], mode: "single" };
    const second = { mode: "single", alias: "A", actions: [{ alias: "wait", delay: 1 }] };

    expect(isSameConfig(first, second)).toBe(true);
  });

  it("counts the order of a list, a value and a key more", () => {
    expect(isSameConfig({ actions: [1, 2] }, { actions: [2, 1] })).toBe(false);
    expect(isSameConfig({ alias: "A" }, { alias: "B" })).toBe(false);
    expect(isSameConfig({ alias: "A" }, { alias: "A", mode: "single" })).toBe(false);
    expect(isSameConfig({ alias: "A" }, { alias: "A", mode: null })).toBe(false);
  });

  it("takes a key set to undefined as missing", () => {
    expect(isSameConfig({ alias: "A", mode: undefined }, { alias: "A" })).toBe(true);
  });
});

describe("dropFrom", () => {
  it("gives a new object without the entry", () => {
    const drafts = { "sensor.a": 1, "sensor.b": 2 };
    const rest = dropFrom(drafts, "sensor.a");

    expect(rest).toEqual({ "sensor.b": 2 });
    expect(rest).not.toBe(drafts);
    expect(drafts).toEqual({ "sensor.a": 1, "sensor.b": 2 });
  });
});

describe("moveIn (Fund 106)", () => {
  const draft: Draft<number> = { base: 1, value: 2 };

  it("puts the draft under the new entity ID and nothing under the old one", () => {
    expect(moveIn({ "a.x": draft, "a.z": draft }, [{ from: "a.x", to: "a.y" }])).toEqual({
      "a.y": draft,
      "a.z": draft,
    });
  });

  it("answers the same object when the entry has no draft", () => {
    const drafts = { "a.z": draft };

    expect(moveIn(drafts, [{ from: "a.x", to: "a.y" }])).toBe(drafts);
  });
});

describe("moveIn: several at once (Fund 132)", () => {
  const [first, second] = [
    { base: 1, value: 2 },
    { base: 3, value: 4 },
  ];

  it("an ID handed on: each draft ends at its own entry", () => {
    const moves = [
      { from: "a.new", to: "a.x" },
      { from: "a.x", to: "a.old" },
    ];
    expect(moveIn({ "a.x": first, "a.new": second }, moves)).toEqual({
      "a.old": first,
      "a.x": second,
    });
    expect(moveIn({ "a.x": first }, moves)).toEqual({ "a.old": first });
  });

  it("swapped: none is overwritten, in either order", () => {
    const moves = [
      { from: "a.x", to: "a.y" },
      { from: "a.y", to: "a.x" },
    ];
    for (const order of [moves, [...moves].reverse()]) {
      expect(moveIn({ "a.x": first, "a.y": second }, order)).toEqual({
        "a.y": first,
        "a.x": second,
      });
    }
  });
});

describe("copyIn (Frage 1, „Duplizieren“ with the edits)", () => {
  const draft: Draft<number> = { base: 1, value: 2 };

  it("puts a copy of the draft under the copy and keeps the original's", () => {
    const drafts = copyIn({ "a.x": draft }, { from: "a.x", to: "a.y" }, (kept) => ({
      ...kept,
      value: 3,
    }));

    expect(drafts).toEqual({ "a.x": draft, "a.y": { base: 1, value: 3 } });
  });

  it("answers the same object when the entry has no draft", () => {
    const drafts = { "a.z": draft };

    expect(copyIn(drafts, { from: "a.x", to: "a.y" })).toBe(drafts);
  });
});
