import { describe, expect, it } from "vitest";

import { MAX_OPEN_TABS } from "@/constants/detailTabs";
import { NEW_GROUP_ID } from "@/constants/groupHelpers";

import { readStoredTabs, tabListOf, toStoredTabs } from "../storedTabs";
import { activeTabOf, emptyTabList, openInNewTabs, rememberIn, withTrail } from "../tabList";

const A = "automation.a";
const B = "light.b";
const NINE = Array.from({ length: 9 }, (_, index) => `light.l${index}`);
const stored = (value: unknown) => readStoredTabs(JSON.stringify(value));

describe("readStoredTabs: the browser's storage may hold anything", () => {
  it.each([
    ["no JSON", "{v:1"],
    ["an empty text", ""],
    ["no text at all", 7],
    ["a list", "[1]"],
    ["null", "null"],
    ["no version", JSON.stringify({ ids: [A], active: 0 })],
    ["another version", JSON.stringify({ v: 2, ids: [A], active: 0 })],
    ["the version as a text", JSON.stringify({ v: "1", ids: [A], active: 0 })],
    ["ids that are no list", JSON.stringify({ v: 1, ids: { 0: A }, active: 0 })],
    ["far too long", JSON.stringify({ v: 1, ids: [A], active: 0, x: "x".repeat(10_000) })],
  ])("%s: not readable", (_, raw) => {
    expect(readStoredTabs(raw)).toBeNull();
  });

  it("more than five: the first five", () => {
    expect(stored({ v: 1, ids: NINE, active: 2 })).toEqual({
      ids: NINE.slice(0, MAX_OPEN_TABS),
      active: 2,
    });
  });

  it.each([
    ["a number", 12],
    ["an object", { entityId: B }],
    ["256 characters", `light.${"a".repeat(250)}`],
    ["HTML", "light.<img src=x onerror=alert(1)>"],
    ["no dot", "light"],
    ["two dots", "light.a.b"],
    ["capital letters", "Light.A"],
    ["the page of a new group", NEW_GROUP_ID],
    ["the same ID again", A],
  ])("%s falls out, and the active place still means the same tab", (_, bad) => {
    expect(stored({ v: 1, ids: [A, bad, B], active: 2 })).toEqual({ ids: [A, B], active: 1 });
  });

  it("an empty tab stays, nothing left is one empty tab", () => {
    expect(stored({ v: 1, ids: [A, null], active: 1 })).toEqual({ ids: [A, null], active: 1 });
    expect(stored({ v: 1, ids: [], active: 0 })).toEqual({ ids: [null], active: 0 });
    expect(stored({ v: 1, ids: [5], active: 0 })).toEqual({ ids: [null], active: 0 });
  });

  it.each([undefined, null, -1, 2, 0.5, "1", 1e9])("active %s: the first one", (active) => {
    expect(stored({ v: 1, ids: [A, B], active })).toEqual({ ids: [A, B], active: 0 });
  });

  it("the active tab itself falls out: the first one", () => {
    expect(stored({ v: 1, ids: [A, "light", B], active: 1 })).toEqual({ ids: [A, B], active: 0 });
  });

  it("passes nothing else on", () => {
    const raw = '{"v":1,"ids":["light.b"],"active":0,"__proto__":{"x":1},"name":"<b>"}';
    const read = readStoredTabs(raw);
    expect(Object.keys(read ?? {})).toEqual(["ids", "active"]);
    expect(Object.getPrototypeOf(read)).toBe(Object.prototype);
  });
});

describe("toStoredTabs", () => {
  it("keeps IDs and the active place only", () => {
    let list = openInNewTabs(emptyTabList(), [A, B]);
    list = rememberIn(list, { entityId: A, scrollTop: 40, runId: "run" });
    list = withTrail(list, [{ card: null } as never]);

    expect(JSON.parse(toStoredTabs(list))).toEqual({ v: 1, ids: [null, A, B], active: 2 });
  });

  it("comes back the same, each as if just opened", () => {
    const raw = toStoredTabs(openInNewTabs(emptyTabList(), [A, B]));
    const read = readStoredTabs(raw);
    const list = tabListOf(read ?? { ids: [], active: 0 });

    expect(activeTabOf(list)).toMatchObject({ entityId: B, trail: [], view: null, runId: null });
    expect(list.nextKey).toBe(4);
    expect(toStoredTabs(list)).toBe(raw);
  });
});
