// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";

import { MAX_OPEN_TABS } from "@/constants/detailTabs";
import { CATEGORY_FILTER } from "@/constants/entries";
import { NEW_GROUP_ID } from "@/constants/groupHelpers";

import { useBlueprintFillStore } from "../blueprintFillStore";
import { useDetailTabsStore } from "../detailTabsStore";
import { useSettingsStore } from "../settingsStore";
import { useStudioStore } from "../studioStore";

const A = "automation.a";
const B = "script.b";
const C = "light.c";

type Fill = NonNullable<ReturnType<typeof useBlueprintFillStore>["fill"]>;

/** Answers the media query of the phone layout, and turns it over later. */
function mockPhone(isPhone: boolean): (isPhone: boolean) => void {
  let onChange: ((event: { matches: boolean }) => void) | null = null;
  const query = {
    matches: isPhone,
    addEventListener: (_: string, listener: typeof onChange) => (onChange = listener),
    removeEventListener: () => {},
  };
  window.matchMedia = (() => query) as unknown as typeof window.matchMedia;

  return (matches) => {
    query.matches = matches;
    onChange?.({ matches });
  };
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});
afterEach(() => {
  Reflect.deleteProperty(window, "matchMedia");
});

/** Tabs with these entries, the last one active. */
function setUp(...entityIds: string[]) {
  const studio = useStudioStore();
  const tabs = useDetailTabsStore();
  useSettingsStore().isTabsEnabled = true;
  const [first, ...others] = entityIds;
  if (first) studio.selectEntry(first);
  tabs.openMany(others);

  const ids = () => tabs.tabs.map((tab) => tab.entityId);
  const keyOf = (entityId: string) => tabs.tabs.find((tab) => tab.entityId === entityId)?.key ?? -1;
  return { studio, tabs, ids, keyOf };
}

describe("detailTabsStore: one entry, one tab", () => {
  it("an entry open in another tab is shown there (F1: links; the same for every way)", () => {
    const { studio, tabs, ids, keyOf } = setUp(A, B);

    studio.selectEntry(A);

    expect(ids()).toEqual([A, B]);
    expect(tabs.active.key).toBe(keyOf(A));
  });

  it("what the app opens itself takes the place of the active tab (F2)", () => {
    const { studio, tabs, ids } = setUp(A, B);

    // A duplicated automation, one from a blueprint …: all of them select their entry
    studio.selectEntry("automation.a_2");

    expect(ids()).toEqual([A, "automation.a_2"]);
    expect(tabs.active.entityId).toBe("automation.a_2");
  });

  it("arrow keys through the list are clicks: the active tab follows them (F6)", () => {
    const { studio, tabs, ids, keyOf } = setUp(A, B);

    for (const entityId of [C, "light.d", A, C]) studio.selectEntry(entityId);

    // light.d took the second tab, A was open in the first, which then shows C
    expect(ids()).toEqual([C, "light.d"]);
    expect(tabs.active.key).toBe(keyOf(C));
  });

  it("switching, adding and closing select what the active tab shows", () => {
    const { studio, tabs, keyOf } = setUp(A, B);

    tabs.activate(keyOf(A));
    expect(studio.selectedEntityId).toBe(A);

    expect(tabs.add()).toBe(true);
    expect(studio.selectedEntityId).toBeNull();

    studio.selectEntry(C);
    tabs.close(keyOf(C));
    expect(studio.selectedEntityId).toBe(B);
  });

  it("an entry dropped on a tab takes its place", () => {
    const { studio, tabs, ids, keyOf } = setUp(A, B);

    tabs.replace({ key: keyOf(A), entityId: C });

    expect(ids()).toEqual([C, B]);
    expect(studio.selectedEntityId).toBe(C);
  });

  it("no more than five: the sixth changes nothing", () => {
    const { studio, tabs } = setUp(A, B, C, "light.d", "light.e");

    expect(tabs.add()).toBe(false);
    expect(tabs.openMany(["light.f"])).toBe(false);

    expect(tabs.tabs).toHaveLength(5);
    expect(studio.selectedEntityId).toBe("light.e");
  });

  it("closing the open entry in the detail empties its tab", () => {
    const { studio, ids } = setUp(A, B);

    studio.selectEntry(null);

    expect(ids()).toEqual([A, null]);
  });

  it("entries gone: the neighbour is shown, a tab in the background closes quietly", () => {
    const { studio, tabs, ids } = setUp(A, B, C);

    tabs.dropGone([A]);
    expect(studio.selectedEntityId).toBe(C);

    tabs.dropGone([C]);
    expect(ids()).toEqual([B]);
    expect(studio.selectedEntityId).toBe(B);

    tabs.dropGone([B]);
    expect(ids()).toEqual([null]);
    expect(studio.selectedEntityId).toBeNull();
  });

  it("a new entity ID keeps the tab", () => {
    const { studio, tabs, ids } = setUp(A, B);

    tabs.move([{ from: B, to: "script.new" }]);
    studio.selectEntry("script.new");

    expect(ids()).toEqual([A, "script.new"]);
  });

  it("a new entity ID keeps what the tab remembers and its way back", () => {
    const { studio, tabs, ids } = setUp(A);
    tabs.jump({ from: { entityId: A, name: "A", tab: "flow" }, to: B });
    tabs.remember({ entityId: B, view: "versions" });

    tabs.move([{ from: B, to: "script.new" }]);
    // The detail notes the place it was scrolled to under the old ID, once the new one shows
    studio.selectEntry("script.new");
    tabs.remember({ entityId: B, scrollTop: 120 });

    expect(ids()).toEqual(["script.new"]);
    expect(tabs.takeMemory("script.new")).toMatchObject({ view: "versions", scrollTop: 120 });
    expect(tabs.active.trail).toHaveLength(1);
  });

  it("a new entity ID in the background changes nothing that is shown", () => {
    const { studio, tabs, ids } = setUp(A, B);

    tabs.move([{ from: A, to: "automation.new" }]);

    expect(ids()).toEqual(["automation.new", B]);
    expect(studio.selectedEntityId).toBe(B);
  });
});

describe("detailTabsStore: pages without tabs (F4)", () => {
  it("the check-up keeps the tabs, and leaving it shows the active one again", async () => {
    const { studio, ids } = setUp(A, B);

    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(null);
    await nextTick();
    expect(ids()).toEqual([A, B]);
    expect(studio.selectedEntityId).toBeNull();

    studio.selectCategory("Flur");
    await nextTick();
    expect(studio.selectedEntityId).toBe(B);
  });

  it("an entry opened from a card opens like any other, and the card comes back", async () => {
    const { studio, ids } = setUp(A, B);
    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(null);

    studio.selectEntry(C);
    studio.selectEntry(null);
    await nextTick();

    expect(ids()).toEqual([A, C]);
    expect(studio.selectedEntityId).toBeNull();
  });

  it("the blueprints too", async () => {
    const { studio, ids } = setUp(A);
    studio.selectCategory(CATEGORY_FILTER.blueprints);
    studio.selectEntry(null);
    studio.selectCategory(CATEGORY_FILTER.all);
    await nextTick();

    expect(ids()).toEqual([A]);
    expect(studio.selectedEntityId).toBe(A);
  });

  it("a new group is never in a tab, and discarding it shows the tab again", async () => {
    const { studio, tabs, ids } = setUp(A);

    studio.selectEntry(NEW_GROUP_ID);
    await nextTick();
    expect(tabs.isTabPlace).toBe(false);
    expect(ids()).toEqual([A]);

    studio.selectEntry(null);
    await nextTick();
    expect(ids()).toEqual([A]);
    expect(studio.selectedEntityId).toBe(A);
  });

  // Open with the owner (27.12.): "+" while a card or a blueprint is chosen. One place in the
  // store decides it (`isEmptyInFront` in `apply`)
  it("„+“ in the check-up shows the empty tab until a card is chosen, also the same one", async () => {
    const { studio, tabs, ids } = setUp(A);
    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(null);
    studio.selectEntry(B);

    tabs.add();
    expect(tabs.isTabPlace).toBe(true);
    expect(studio.selectedEntityId).toBeNull();

    // A click on the card that is chosen already: nothing but this call
    studio.selectEntry(null);
    await nextTick();
    expect(tabs.isTabPlace).toBe(false);
    expect(ids()).toEqual([B, null]);
  });

  it("the empty tab in front of a card takes the next entry", () => {
    const { studio, tabs, ids } = setUp(A);
    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(null);
    studio.selectEntry(B);
    tabs.add();

    studio.selectEntry(C);

    expect(ids()).toEqual([B, C]);
    expect(tabs.isEmptyInFront).toBe(false);
  });

  it("„x“ with an empty tab as the next one shows that tab, not the card", () => {
    const { studio, tabs } = setUp();
    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(null);
    studio.selectEntry(B);

    tabs.close(tabs.active.key);

    expect(tabs.isTabPlace).toBe(true);
    expect(tabs.active.entityId).toBeNull();
  });

  // Open with the owner (27.12.): one place decides it (`pageBehind` in `useTabPlace`)
  it("an entry opened from a card and deleted: the card is back, its tab closes", async () => {
    const { studio, tabs, ids } = setUp(A);
    tabs.add();
    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(null);
    studio.selectEntry(B);

    tabs.dropGone([B]);
    await nextTick();

    expect(ids()).toEqual([A]);
    expect(tabs.isTabPlace).toBe(false);
    expect(studio.selectedEntityId).toBeNull();

    studio.selectCategory(CATEGORY_FILTER.all);
    await nextTick();
    expect(studio.selectedEntityId).toBe(A);
  });

  it("one that was not opened from the card gives way to its neighbour", async () => {
    const { studio, tabs, keyOf } = setUp(A, B);
    studio.selectCategory(CATEGORY_FILTER.checkup);
    tabs.activate(keyOf(B));

    tabs.dropGone([B]);
    await nextTick();

    expect(studio.selectedEntityId).toBe(A);
    expect(tabs.isTabPlace).toBe(true);
  });

  it("what a filled blueprint creates opens in the active tab", async () => {
    const { studio, ids } = setUp(A, B);
    const fillStore = useBlueprintFillStore();
    fillStore.fill = {} as Fill;
    studio.selectEntry(null);
    await nextTick();
    expect(ids()).toEqual([A, B]);

    fillStore.fill = null;
    studio.selectEntry(C);
    await nextTick();

    expect(ids()).toEqual([A, C]);
  });

  it("also when the page tells of the new entry before it ends", async () => {
    const { studio, tabs, ids } = setUp(A, B);
    const fillStore = useBlueprintFillStore();
    fillStore.fill = {} as Fill;
    studio.selectEntry(null);
    await nextTick();

    studio.selectEntry(C);
    expect(ids()).toEqual([A, B]);
    fillStore.fill = null;

    expect(ids()).toEqual([A, C]);
    expect(tabs.active.entityId).toBe(C);
  });

  it("a page that ends over the open entry changes no tab", () => {
    const { tabs, ids } = setUp(A, B);
    const fillStore = useBlueprintFillStore();
    fillStore.fill = {} as Fill;
    const before = tabs.tabs;

    fillStore.fill = null;

    expect(ids()).toEqual([A, B]);
    expect(tabs.tabs).toBe(before);
  });
});

describe("detailTabsStore: resting", () => {
  it("does nothing while it is switched off", async () => {
    const { studio, ids } = setUp(A, B);
    useSettingsStore().isTabsEnabled = false;

    studio.selectEntry(C);
    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(null);
    studio.selectCategory(CATEGORY_FILTER.all);
    await nextTick();

    expect(ids()).toEqual([A, B]);
    expect(studio.selectedEntityId).toBeNull();
  });

  it("is on at first", () => {
    expect(useDetailTabsStore().isLive).toBe(true);
  });

  it("an entry gone while the tabs rest leaves empty details, its tab is closed all the same", () => {
    const { studio, tabs, ids } = setUp(A, B);
    useSettingsStore().isTabsEnabled = false;

    tabs.dropGone([B]);

    expect(ids()).toEqual([A]);
    expect(studio.selectedEntityId).toBeNull();
    expect(tabs.current.entityId).toBeNull();
  });

  it("switched on again it takes over what is open, like a click", () => {
    const { studio, ids } = setUp(A, B);
    useSettingsStore().isTabsEnabled = false;
    studio.selectEntry(C);

    useSettingsStore().isTabsEnabled = true;

    expect(ids()).toEqual([A, C]);
  });

  it("rests on phones, and a wider window takes over what is open", async () => {
    const turn = mockPhone(true);
    const { studio, tabs, ids } = setUp();
    studio.selectEntry(A);
    expect(tabs.isLive).toBe(false);
    expect(ids()).toEqual([null]);

    turn(false);
    await nextTick();

    expect(tabs.isLive).toBe(true);
    expect(ids()).toEqual([A]);
  });
});

describe("detailTabsStore: the rule holds after every step", () => {
  /** A repeatable row of numbers below `end`, so a failure can be run again. */
  function numbers(seed: number): (end: number) => number {
    let state = seed;
    return (end) => {
      state = (state * 48271) % 2147483647;
      return state % end;
    };
  }

  const ENTRIES = [A, B, C, "light.d", "light.e", "scene.f", "switch.g"];

  it.each(Array.from({ length: 40 }, (_, index) => index + 1))("random steps %i", async (seed) => {
    const { studio, tabs, ids } = setUp();
    const next = numbers(seed);
    const anyKey = () => tabs.tabs[next(tabs.tabs.length)]?.key ?? -1;
    const anyEntry = () => ENTRIES[next(ENTRIES.length)] ?? A;
    const steps: Record<string, () => void> = {
      open: () => studio.selectEntry(anyEntry()),
      openMany: () => tabs.openMany([anyEntry(), anyEntry()]),
      replace: () => tabs.replace({ key: anyKey(), entityId: anyEntry() }),
      add: () => tabs.add(),
      close: () => tabs.close(anyKey()),
      activate: () => tabs.activate(anyKey()),
      delete: () => tabs.dropGone([anyEntry()]),
      clear: () => studio.selectEntry(null),
      newGroup: () => studio.selectEntry(NEW_GROUP_ID),
      enterCheckup: () => {
        studio.selectCategory(CATEGORY_FILTER.checkup);
        studio.selectEntry(null);
      },
      leaveCheckup: () => studio.selectCategory(CATEGORY_FILTER.all),
    };
    const names = Object.keys(steps);
    const done: string[] = [];
    const broken: string[] = [];

    for (let round = 0; round < 60; round++) {
      const name = names[next(names.length)] ?? "open";
      done.push(name);
      steps[name]?.();
      await nextTick();

      const open = ids().filter((id) => id !== null);
      const count = tabs.tabs.length;
      const isRight =
        new Set(open).size === open.length &&
        count > 0 &&
        count <= MAX_OPEN_TABS &&
        !open.includes(NEW_GROUP_ID) &&
        (!tabs.isTabPlace || studio.selectedEntityId === tabs.active.entityId);
      if (!isRight) broken.push(`after ${done.join(", ")}: ${ids().join(" | ")}`);
    }

    expect(broken).toEqual([]);
  });
});
