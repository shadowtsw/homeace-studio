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
  moveEntry,
  openEntry,
  openInNewTabs,
  showInTab,
  type TabList,
} from "../tabList";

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
    const list = moveEntry(start, { from: A, to: "automation.new" });

    expect(ids(list)).toEqual(["automation.new", B, C]);
    expect(keyOf(list, "automation.new")).toBe(keyOf(start, A));
    expect(activeId(list)).toBe(C);
  });

  it("never leaves two tabs with the new ID", () => {
    const list = moveEntry(open(A, B, C), { from: A, to: C });

    expect(ids(list)).toEqual([C, B]);
    expect(activeId(list)).toBe(C);
  });
});
