import { describe, expect, it } from "vitest";

import { MAX_OPEN_TABS } from "@/constants/detailTabs";

import {
  activateTab,
  activeTabOf,
  addTab,
  clearTab,
  closeTab,
  dropEntries,
  emptyTabList,
  jumpTo,
  moveEntries,
  openEntry,
  openFrom,
  openInNewTabs,
  rememberIn,
  showInTab,
  stepBack,
  withTrail,
  type TabList,
} from "../tabList";
import type { TrailStep } from "../trail";

const A = "automation.a";
const B = "script.b";
const C = "light.c";
const D = "scene.d";

/** One tab per entry, the last one active. */
function open(...entityIds: string[]): TabList {
  const [first, ...others] = entityIds;
  const start = first ? openEntry(emptyTabList(), first) : emptyTabList();
  return openInNewTabs(start, others);
}

const ids = (list: TabList) => list.tabs.map((tab) => tab.entityId);
const activeId = (list: TabList) => activeTabOf(list).entityId;
const keyOf = (list: TabList, entityId: string) =>
  list.tabs.find((tab) => tab.entityId === entityId)?.key ?? -1;

describe("tabList: opening", () => {
  it("replaces what the active tab shows", () => {
    const list = openEntry(open(A, B), C);

    expect(ids(list)).toEqual([A, C]);
    expect(activeId(list)).toBe(C);
  });

  it("goes to the tab that has the entry already", () => {
    const list = openEntry(open(A, B, C), A);

    expect(ids(list)).toEqual([A, B, C]);
    expect(activeId(list)).toBe(A);
  });

  it("shows an entry in a tab in the background, which becomes active", () => {
    const start = open(A, B);
    const list = showInTab(start, { key: keyOf(start, A), entityId: C });

    expect(ids(list)).toEqual([C, B]);
    expect(activeId(list)).toBe(C);
  });

  it("an entry dropped on another tab than its own goes to its own", () => {
    const start = open(A, B, C);
    const list = showInTab(start, { key: keyOf(start, A), entityId: B });

    expect(ids(list)).toEqual([A, B, C]);
    expect(activeId(list)).toBe(B);
  });
});

describe("tabList: new tabs", () => {
  it("adds an empty one at the end", () => {
    const list = addTab(activateTab(open(A, B), 1));

    expect(ids(list)).toEqual([A, B, null]);
    expect(activeId(list)).toBeNull();
  });

  it("has at most five", () => {
    let list = open(A);
    for (let round = 0; round < MAX_OPEN_TABS + 2; round++) list = addTab(list);

    expect(list.tabs).toHaveLength(5);
    expect(addTab(list)).toBe(list);
  });

  it("opens several at once, each once, the last one active", () => {
    const list = openInNewTabs(open(A), [B, C, B, A]);

    expect(ids(list)).toEqual([A, B, C]);
    expect(activeId(list)).toBe(A);
  });

  it("opens none of several when not all of them fit", () => {
    const full = open(A, B, C, D);

    expect(openInNewTabs(full, ["light.e", "light.f"])).toBe(full);
  });

  it("uses no key twice, also after the newest tab was closed", () => {
    const start = open(A, B);
    const list = addTab(closeTab(start, keyOf(start, B)));

    expect(list.activeKey).not.toBe(keyOf(start, B));
  });
});

describe("tabList: closing", () => {
  it("the active tab hands over to its right neighbour", () => {
    const start = openEntry(open(A, B, C), B);

    expect(activeId(closeTab(start, keyOf(start, B)))).toBe(C);
  });

  it("at the end the left neighbour takes over", () => {
    const start = open(A, B, C);

    expect(activeId(closeTab(start, keyOf(start, C)))).toBe(B);
  });

  it("a tab in the background changes nothing about the active one", () => {
    const start = open(A, B, C);
    const list = closeTab(start, keyOf(start, A));

    expect(ids(list)).toEqual([B, C]);
    expect(activeId(list)).toBe(C);
  });

  it("the last tab stays, empty", () => {
    const start = open(A);

    expect(ids(closeTab(start, keyOf(start, A)))).toEqual([null]);
    expect(ids(clearTab(start, keyOf(start, A)))).toEqual([null]);
  });
});

describe("tabList: entries gone or with a new ID", () => {
  it("closes every tab whose entry is gone, and skips gone neighbours", () => {
    const start = openEntry(open(A, B, C, D), B);
    const list = dropEntries(start, new Set([B, C]));

    expect(ids(list)).toEqual([A, D]);
    expect(activeId(list)).toBe(D);
  });

  it("keeps an empty tab when all are gone", () => {
    expect(ids(dropEntries(open(A, B), new Set([A, B])))).toEqual([null]);
  });

  it("leaves the list alone when none of them is open", () => {
    const start = addTab(open(A));

    expect(dropEntries(start, new Set([B]))).toBe(start);
  });

  it("a new entity ID keeps the tab, its place and the active one", () => {
    const start = open(A, B, C);
    const list = moveEntries(start, [{ from: A, to: "automation.new" }]);

    expect(ids(list)).toEqual(["automation.new", B, C]);
    expect(keyOf(list, "automation.new")).toBe(keyOf(start, A));
    expect(activeId(list)).toBe(C);
  });

  it("an ID handed on or swapped: every tab goes on with its own entry (Fund 132)", () => {
    const start = open(A, B, C);
    const handedOn = moveEntries(start, [
      { from: A, to: "automation.old" },
      { from: C, to: A },
    ]);
    expect(ids(handedOn)).toEqual(["automation.old", B, A]);
    expect(keyOf(handedOn, A)).toBe(keyOf(start, C));
    expect(activeId(handedOn)).toBe(A);

    const swapped = moveEntries(start, [
      { from: A, to: C },
      { from: C, to: A },
    ]);
    expect(ids(swapped)).toEqual([C, B, A]);
    expect(activeId(swapped)).toBe(A);
  });

  it("no way leads back to one that is gone: its ID may be another entry's", () => {
    const step = (entityId: string): TrailStep => ({ entityId, name: entityId, tab: null });
    const start = withTrail(open(A, B), [step(C), step(A)]);

    expect(activeTabOf(dropEntries(start, new Set([C]))).trail).toEqual([step(A)]);
  });

  it("never leaves two tabs with the new ID", () => {
    const list = moveEntries(open(A, B, C), [{ from: A, to: C }]);

    expect(ids(list)).toEqual([C, B]);
    expect(activeId(list)).toBe(C);
  });
});

describe("tabList: what a tab remembers", () => {
  it("stays with the tab while others are looked at, and goes with new content", () => {
    const start = rememberIn(open(A, B), { entityId: A, view: "history", scrollTop: 120 });

    const back = activeTabOf(openEntry(start, A));
    expect(back).toMatchObject({ view: "history", scrollTop: 120, runId: null });

    const other = activeTabOf(openEntry(openEntry(start, A), C));
    expect(other).toMatchObject({ view: null, scrollTop: null, trail: [] });
  });

  it("notes nothing about an entry that is in no tab", () => {
    const start = open(A);

    expect(rememberIn(start, { entityId: B, view: "history" })).toBe(start);
  });
});

describe("tabList: ways back", () => {
  const from = (entityId: string): TrailStep => ({ entityId, name: entityId, tab: "dependencies" });

  it("a link opens in the same tab and lengthens its way", () => {
    const list = jumpTo(jumpTo(open(A), { from: from(A), to: B }), { from: from(B), to: C });

    expect(ids(list)).toEqual([C]);
    expect(activeTabOf(list).trail).toEqual([from(A), from(B)]);
  });

  it("a link to an entry of another tab goes there, on top of that tab's own way", () => {
    const start = openEntry(withTrail(open(A, B), [from(C)]), A);
    const list = jumpTo(start, { from: from(A), to: B });

    expect(ids(list)).toEqual([A, B]);
    expect(activeId(list)).toBe(B);
    expect(activeTabOf(list).trail).toEqual([from(C), from(A)]);
  });

  it("going to and fro between two tabs does not pile up steps", () => {
    let list = open(A, B);
    for (let round = 0; round < 3; round++) {
      list = jumpTo(list, { from: from(B), to: A });
      list = jumpTo(list, { from: from(A), to: B });
    }

    expect(list.tabs.map((tab) => tab.trail)).toEqual([[from(B)], [from(A)]]);
  });

  it("a new group is no part of the way the tab had before", () => {
    const start = withTrail(open(A), [from(C)]);
    const group: TrailStep = { entityId: "homeace:new-group", name: "Neue Gruppe", tab: null };
    const list = jumpTo(start, { from: group, to: B });

    expect(activeTabOf(list).trail).toEqual([group]);
    expect(ids(stepBack(list, { step: group, left: [] }))).toEqual([B]);
  });

  it("back opens the place in the same tab, on the tab of the step", () => {
    const start = jumpTo(open(A), { from: from(A), to: B });
    const list = stepBack(start, { step: from(A), left: [] });

    expect(ids(list)).toEqual([A]);
    expect(activeTabOf(list)).toMatchObject({ view: "dependencies", trail: [] });
  });

  it("only the last card counts, and it goes on top", () => {
    const first = openFrom(open(A), { entityId: B, step: { card: "gone" } });
    const list = openFrom(first, { entityId: B, step: { card: "stale" } });

    expect(activeTabOf(list).trail).toEqual([{ card: "stale" }]);
  });

  it("a new entity ID moves the ways back to it too", () => {
    const start = jumpTo(open(A), { from: from(A), to: B });
    const list = moveEntries(start, [{ from: A, to: "automation.new" }]);

    expect(activeTabOf(list).trail).toEqual([{ ...from(A), entityId: "automation.new" }]);
  });
});
