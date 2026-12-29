// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { DETAIL_TAB } from "@/constants/entries";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useDetailTabsStore } from "../detailTabsStore";
import { useDetailTrailStore } from "../detailTrailStore";
import { useEntriesStore } from "../entriesStore";
import { useLookupsStore } from "../lookupsStore";
import { useSettingsStore } from "../settingsStore";
import { useStudioStore } from "../studioStore";

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

/** The studio with automation.a open and the open tabs switched off (with them: detailTabsWays.spec.ts). */
function setUp() {
  const studio = useStudioStore();
  useSettingsStore().isTabsEnabled = false;
  const trail = useDetailTrailStore();
  studio.selectEntry("automation.a");
  const returnTab = (entityId: string) => useDetailTabsStore().takeMemory(entityId)?.view ?? null;

  return { studio, trail, returnTab };
}

const fromA = { entityId: "automation.a", name: "Morgens", tab: DETAIL_TAB.dependencies };

describe("detailTrailStore: back after a jump by link (owner, 05.12.)", () => {
  it("a jump opens the target and says where it came from", () => {
    const { studio, trail } = setUp();
    expect(trail.backLabel).toBeNull();

    trail.jump({ from: fromA, to: "light.hall" });

    expect(studio.selectedEntityId).toBe("light.hall");
    expect(trail.backLabel).toBe("Morgens");
  });

  it("back opens the origin on the tab it came from, once", () => {
    const { studio, trail, returnTab } = setUp();
    trail.jump({ from: fromA, to: "light.hall" });

    expect(trail.back()).toBe(true);
    expect(studio.selectedEntityId).toBe("automation.a");
    expect(trail.backLabel).toBeNull();
    expect(returnTab("automation.a")).toBe(DETAIL_TAB.dependencies);
    expect(returnTab("automation.a")).toBeNull();
  });

  it("several jumps go back step by step", () => {
    const { studio, trail, returnTab } = setUp();
    trail.jump({ from: fromA, to: "light.group" });
    trail.jump({
      from: { entityId: "light.group", name: "Alle Lichter", tab: DETAIL_TAB.settings },
      to: "light.hall",
    });
    expect(trail.backLabel).toBe("Alle Lichter");

    trail.back();
    expect(studio.selectedEntityId).toBe("light.group");
    expect(returnTab("light.group")).toBe(DETAIL_TAB.settings);
    expect(trail.backLabel).toBe("Morgens");

    trail.back();
    expect(studio.selectedEntityId).toBe("automation.a");
    expect(trail.back()).toBe(false);
  });

  it("opening something the normal way (list, navigation) ends the trail", () => {
    const { studio, trail } = setUp();
    trail.jump({ from: fromA, to: "light.hall" });

    studio.selectEntry("script.b");

    expect(trail.backLabel).toBeNull();
    expect(trail.back()).toBe(false);
  });

  it("a link to the open detail itself is no jump", () => {
    const { trail } = setUp();
    trail.jump({ from: fromA, to: "automation.a" });

    expect(trail.backLabel).toBeNull();
  });
});

describe("detailTrailStore: a place gone meanwhile (review T5)", () => {
  /** HA's entries and entities, as the list knows them. */
  function have(entryIds: string[], entityIds: string[] = []) {
    useEntriesStore().entries = entryIds.map((entityId) => ({ entityId }) as Entry);
    useLookupsStore().entities = entityIds.map((entityId) => ({ entityId }) as EntityOption);
  }

  it("skips a step deleted meanwhile and goes back to the one before", () => {
    const { studio, trail } = setUp();
    have(["automation.a", "script.b"], ["light.hall"]);
    trail.jump({ from: fromA, to: "script.b" });
    trail.jump({
      from: { entityId: "script.b", name: "Licht an", tab: DETAIL_TAB.dependencies },
      to: "light.hall",
    });

    // script.b is deleted (or gets another entity ID) while light.hall is open
    have(["automation.a"], ["light.hall"]);

    expect(trail.backLabel).toBe("Morgens");
    expect(trail.back()).toBe(true);
    expect(studio.selectedEntityId).toBe("automation.a");
    expect(trail.back()).toBe(false);
  });

  it("with nothing left to go back to there is no way back", () => {
    const { studio, trail } = setUp();
    have(["automation.a", "script.b"]);
    trail.jump({ from: fromA, to: "script.b" });

    have(["script.b"]);

    expect(trail.backLabel).toBeNull();
    expect(trail.back()).toBe(false);
    expect(studio.selectedEntityId).toBe("script.b");
  });

  it("a disabled entity is still a place to go back to", () => {
    const { trail } = setUp();
    have(["automation.a"]);
    useLookupsStore().disabledEntities = [{ entityId: "light.off" } as EntityOption];
    trail.jump({
      from: { entityId: "light.off", name: "Aus", tab: DETAIL_TAB.dependencies },
      to: "script.b",
    });

    expect(trail.backLabel).toBe("Aus");
  });
});
