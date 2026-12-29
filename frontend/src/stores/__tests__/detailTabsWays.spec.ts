// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";

import { CHECKUP_BATTERY, CHECKUP_TRASH } from "@/constants/checkup";
import { CATEGORY_FILTER } from "@/constants/entries";
import type { TrailStep } from "@/utils/detailTabs/trail";

import { useCheckupStore } from "../checkupStore";
import { useDetailTabsStore } from "../detailTabsStore";
import { useDetailTrailStore } from "../detailTrailStore";
import { useSettingsStore } from "../settingsStore";
import { useStudioStore } from "../studioStore";

const A = "automation.a";
const B = "script.b";
const C = "light.c";
const D = "scene.d";

const from = (entityId: string): TrailStep => ({ entityId, name: entityId, tab: "dependencies" });

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

/** Tabs with these entries, the last one active. */
function setUp(...entityIds: string[]) {
  const studio = useStudioStore();
  const tabs = useDetailTabsStore();
  const trail = useDetailTrailStore();
  useSettingsStore().isTabsEnabled = true;
  const [first, ...others] = entityIds;
  if (first) studio.selectEntry(first);
  tabs.openMany(others);

  const ids = () => tabs.tabs.map((tab) => tab.entityId);
  const go = (entityId: string) =>
    tabs.activate(tabs.tabs.find((tab) => tab.entityId === entityId)?.key ?? -1);
  return { studio, tabs, trail, ids, go };
}

describe("ways back with several open tabs", () => {
  it("each tab has its own: switching away and back ends none", () => {
    const { trail, go } = setUp(A, B);
    go(A);
    trail.jump({ from: from(A), to: C });
    expect(trail.backLabel).toBe(A);

    go(B);
    expect(trail.backLabel).toBeNull();

    go(C);
    expect(trail.backLabel).toBe(A);
  });

  it("opening something else in the tab ends its way, closing it throws the way away", () => {
    const { studio, tabs, trail, ids } = setUp(A, B);
    trail.jump({ from: from(B), to: C });
    studio.selectEntry(D);
    expect(trail.backLabel).toBeNull();

    trail.jump({ from: from(D), to: C });
    tabs.close(tabs.active.key);
    studio.selectEntry(C);
    expect(ids()).toEqual([C]);
    expect(trail.backLabel).toBeNull();
  });

  it("a link to an entry of another tab goes there, and back to the tab it came from (F1)", () => {
    const { studio, tabs, trail, ids, go } = setUp(A, B);
    // Tab 2 has a way of its own
    trail.jump({ from: from(B), to: C });
    go(A);
    tabs.remember({ entityId: A, view: "history", scrollTop: 300 });

    trail.jump({ from: from(A), to: C });
    expect(ids()).toEqual([A, C]);
    expect(studio.selectedEntityId).toBe(C);
    expect(trail.backLabel).toBe(A);

    trail.back();
    expect(ids()).toEqual([A, C]);
    expect(studio.selectedEntityId).toBe(A);
    expect(tabs.takeMemory(A)).toMatchObject({ view: "history", scrollTop: 300 });

    // The own way of tab 2 is on top again
    go(C);
    expect(trail.backLabel).toBe(B);
  });

  it("the entry it came from is in no tab any more: it opens in this one (F1)", () => {
    const { studio, tabs, trail, ids, go } = setUp(A, B);
    go(A);
    trail.jump({ from: from(A), to: B });
    tabs.close(tabs.tabs[0]?.key ?? -1);
    expect(ids()).toEqual([B]);

    trail.back();

    expect(ids()).toEqual([A]);
    expect(studio.selectedEntityId).toBe(A);
    expect(tabs.takeMemory(A)?.view).toBe("dependencies");
  });
});

describe("ways back to a card of the check-up", () => {
  /** The check-up on one of its cards, no entry open. */
  function showCard(card: Parameters<ReturnType<typeof useCheckupStore>["pick"]>[0]) {
    const studio = useStudioStore();
    studio.selectCategory(CATEGORY_FILTER.checkup);
    useCheckupStore().pick(card);
    studio.selectEntry(null);
  }

  it("only the tab opened from the card leads back to it", () => {
    const { studio, trail, go } = setUp(A, B);
    showCard(CHECKUP_TRASH);
    studio.selectEntry(C);
    expect(trail.backCard).toBe(CHECKUP_TRASH);

    go(A);
    expect(trail.backCard).toBeNull();
    expect(trail.backLabel).toBeNull();

    go(C);
    expect(trail.backCard).toBe(CHECKUP_TRASH);
  });

  it("back shows the card it was, and the tabs wait", async () => {
    const { studio, trail, ids } = setUp(A);
    showCard(CHECKUP_TRASH);
    studio.selectEntry(C);
    useCheckupStore().pick(CHECKUP_BATTERY);

    expect(trail.back()).toBe(true);
    await nextTick();

    expect(studio.selectedEntityId).toBeNull();
    expect(useCheckupStore().card).toBe(CHECKUP_TRASH);
    expect(ids()).toEqual([C]);
  });

  it("an entry open in another tab gets the way to the card there", () => {
    const { studio, trail, ids } = setUp(A, B);
    showCard(CHECKUP_TRASH);

    studio.selectEntry(A);

    expect(ids()).toEqual([A, B]);
    expect(trail.backCard).toBe(CHECKUP_TRASH);
  });

  it("outside the check-up the card is no place to go back to", () => {
    const { studio, trail } = setUp(A);
    showCard(CHECKUP_TRASH);
    studio.selectEntry(C);

    studio.selectCategory("Flur");

    expect(trail.backCard).toBeNull();
    expect(trail.back()).toBe(false);
  });
});

describe("ways back when the tabs begin and end to rest", () => {
  it("a way back goes on both times", () => {
    const { trail } = setUp(A);
    trail.jump({ from: from(A), to: B });

    useSettingsStore().isTabsEnabled = false;
    expect(trail.backLabel).toBe(A);
    trail.jump({ from: from(B), to: C });

    useSettingsStore().isTabsEnabled = true;
    expect(trail.steps).toEqual([from(A), from(B)]);
  });

  it("resting, nothing is remembered but the tab a way back leads to, once", () => {
    const { tabs, trail } = setUp(A);
    useSettingsStore().isTabsEnabled = false;
    tabs.remember({ entityId: A, view: "history" });
    expect(tabs.takeMemory(A)?.view).toBeNull();

    trail.jump({ from: from(A), to: B });
    trail.back();
    expect(tabs.takeMemory(A)?.view).toBe("dependencies");
    expect(tabs.takeMemory(A)?.view).toBeNull();
  });
});
