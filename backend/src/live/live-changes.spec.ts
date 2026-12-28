import type { HaEvent } from "../ha/ha.types";
import {
  ANY_CHANGE,
  changedIdsOf,
  LIVE_IDS_MAX,
  liveChangeOf,
  mergeChanges,
  mergeIds,
} from "./live-changes";

const registry = (data: Record<string, unknown>): HaEvent => ({
  event_type: "entity_registry_updated",
  data,
});

describe("changedIdsOf", () => {
  it("names the entity of a state change and of a registry change", () => {
    const state = { event_type: "state_changed", data: { entity_id: "automation.licht" } };
    expect(changedIdsOf(state)).toEqual(["automation.licht"]);
    expect(changedIdsOf(registry({ action: "update", entity_id: "light.bad" }))).toEqual([
      "light.bad",
    ]);
  });

  it("names a renamed entity with both IDs (as HA 2026.12.3 sends it)", () => {
    const event = registry({
      action: "update",
      entity_id: "automation.neu",
      changes: { entity_id: "automation.alt" },
      old_entity_id: "automation.alt",
    });

    expect(changedIdsOf(event)).toEqual(["automation.alt", "automation.neu"]);
  });

  it.each([
    { event_type: "category_registry_updated", data: { action: "update" } },
    { event_type: "area_registry_updated", data: { action: "update", area_id: "bad" } },
    { event_type: "homeassistant_started", data: {} },
    registry({ action: "create" }),
    registry({ action: "update", entity_id: 7 }),
    registry({ action: "update", entity_id: "light.neu", old_entity_id: "<b>" }),
  ])("anything may have changed when no entity is named, or an odd one (%j)", (event) => {
    expect(changedIdsOf(event)).toBeNull();
  });
});

describe("mergeIds", () => {
  it("names every entity once", () => {
    expect(mergeIds(["a.a", "a.b"], ["a.b", "a.c"])).toEqual(["a.a", "a.b", "a.c"]);
  });

  it("one 'anything' or too many IDs make all of it 'anything'", () => {
    expect(mergeIds(["a.a"], null)).toBeNull();
    expect(mergeIds(null, ["a.a"])).toBeNull();

    const full = Array.from({ length: LIVE_IDS_MAX }, (_, index) => `light.l${index}`);
    expect(mergeIds(full, ["light.l0"])).toHaveLength(LIVE_IDS_MAX);
    expect(mergeIds(full, ["light.one_more"])).toBeNull();
  });
});

describe("mergeChanges", () => {
  const switched = (id: string) => ({ ids: [id], isSwitchOnly: true });

  it("a burst is only switching when all of it is, in either order", () => {
    const saved = liveChangeOf(registry({ action: "update", entity_id: "light.b" }));
    expect(saved).toEqual({ ids: ["light.b"], isSwitchOnly: false });

    expect(mergeChanges(switched("light.a"), switched("light.b"))).toEqual({
      ids: ["light.a", "light.b"],
      isSwitchOnly: true,
    });
    expect(mergeChanges(switched("light.a"), saved).isSwitchOnly).toBe(false);
    expect(mergeChanges(saved, switched("light.a")).isSwitchOnly).toBe(false);
  });

  it("never says only switching without naming what", () => {
    expect(mergeChanges(switched("light.a"), ANY_CHANGE)).toEqual(ANY_CHANGE);

    const many = {
      ids: Array.from({ length: LIVE_IDS_MAX }, (_, index) => `light.l${index}`),
      isSwitchOnly: true,
    };
    expect(mergeChanges(many, switched("light.one_more"))).toEqual(ANY_CHANGE);
  });
});
