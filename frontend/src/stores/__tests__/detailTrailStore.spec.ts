// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { DETAIL_TAB } from "@/constants/entries";

import { useDetailTrailStore } from "../detailTrailStore";
import { useStudioStore } from "../studioStore";

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

/** The studio with automation.a open, and its trail. */
function setUp() {
  const studio = useStudioStore();
  const trail = useDetailTrailStore();
  studio.selectEntry("automation.a");

  return { studio, trail };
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
    const { studio, trail } = setUp();
    trail.jump({ from: fromA, to: "light.hall" });

    expect(trail.back()).toBe(true);
    expect(studio.selectedEntityId).toBe("automation.a");
    expect(trail.backLabel).toBeNull();
    expect(trail.takeReturnTab("automation.a")).toBe(DETAIL_TAB.dependencies);
    expect(trail.takeReturnTab("automation.a")).toBeNull();
  });

  it("several jumps go back step by step", () => {
    const { studio, trail } = setUp();
    trail.jump({ from: fromA, to: "light.group" });
    trail.jump({
      from: { entityId: "light.group", name: "Alle Lichter", tab: DETAIL_TAB.settings },
      to: "light.hall",
    });
    expect(trail.backLabel).toBe("Alle Lichter");

    trail.back();
    expect(studio.selectedEntityId).toBe("light.group");
    expect(trail.takeReturnTab("light.group")).toBe(DETAIL_TAB.settings);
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
