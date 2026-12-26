import { describe, expect, it } from "vitest";

import type { HomeFacts } from "@/core/blueprints/form/formModel";
import type { EntityFacts } from "@/core/blueprints/import/selectors";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";

import type { FillRow } from "../fillCandidates";
import { groupNotesOf } from "../groupNotes";

const motion = {
  selector: {
    kind: "entity",
    options: { filter: { domain: "binary_sensor", device_class: "motion" } },
  },
} as unknown as Ingredient;
const motionTarget = {
  selector: {
    kind: "target",
    options: { entity: { domain: "binary_sensor", device_class: "motion" } },
  },
} as unknown as Ingredient;
const anyBinary = {
  selector: { kind: "entity", options: { filter: { domain: "binary_sensor" } } },
} as unknown as Ingredient;

const fact = (entityId: string, extra: Partial<EntityFacts> = {}): EntityFacts => ({
  entityId,
  deviceClass: null,
  integration: "group",
  deviceId: null,
  areaId: null,
  ...extra,
});
const home: HomeFacts = {
  entities: [
    fact("binary_sensor.hall", { deviceClass: "motion", integration: "zha" }),
    fact("binary_sensor.door", { deviceClass: "door", integration: "zha" }),
    fact("binary_sensor.fitting_group", { memberClasses: ["motion"] }),
    fact("binary_sensor.mixed_group", { memberClasses: ["motion", "occupancy"] }),
    fact("binary_sensor.silent_group", { memberClasses: null }),
    fact("binary_sensor.empty_group", { memberClasses: [] }),
    fact("binary_sensor.own_class_group", { deviceClass: "motion", memberClasses: ["door"] }),
  ],
  devices: [],
  areaIds: ["hall"],
};

const row = (id: string, extra: Partial<FillRow> = {}): FillRow => ({
  id,
  name: id,
  areaId: null,
  folder: null,
  isDevice: false,
  ...extra,
});
const notes = (
  lists: { here?: string[]; loose?: string[]; others?: string[] },
  ingredient: Ingredient = motion,
) =>
  groupNotesOf({
    candidates: {
      here: (lists.here ?? []).map((id) => row(id)),
      loose: (lists.loose ?? []).map((id) => row(id)),
      others: (lists.others ?? []).map((id) => row(id)),
    },
    ingredient,
    home,
  });

/** Where the fill list differs from HA's own picker because of a group's members (0.17.3). */
describe("groupNotesOf", () => {
  it("says nothing when no group is in the list because of its members", () => {
    expect(notes({ here: ["binary_sensor.hall"], others: ["binary_sensor.door"] })).toEqual({
      fit: false,
      misfit: false,
      empty: false,
    });
    // A class of its own: HA's picker offers it too
    expect(notes({ here: ["binary_sensor.own_class_group"] }).fit).toBe(false);
  });

  it("fit: a group among what fits is there because of its members, here or below", () => {
    expect(notes({ here: ["binary_sensor.hall", "binary_sensor.fitting_group"] })).toEqual({
      fit: true,
      misfit: false,
      empty: false,
    });
    expect(notes({ loose: ["binary_sensor.fitting_group"] }).fit).toBe(true);
  });

  it("misfit: a group under what does not fit is there because of a member", () => {
    expect(notes({ others: ["binary_sensor.door", "binary_sensor.mixed_group"] })).toEqual({
      fit: false,
      misfit: true,
      empty: false,
    });
  });

  it("empty: a group without a member HA runs is there for that, not because of a member", () => {
    expect(notes({ others: ["binary_sensor.door", "binary_sensor.empty_group"] })).toEqual({
      fit: false,
      misfit: false,
      empty: true,
    });
    // Both kinds of group there: both sentences
    const both = ["binary_sensor.mixed_group", "binary_sensor.empty_group"];
    expect(notes({ others: both })).toEqual({ fit: false, misfit: true, empty: true });
  });

  it("a group nobody can tell of gets no sentence: it is not there because of a member", () => {
    expect(notes({ others: ["binary_sensor.silent_group"] })).toEqual({
      fit: false,
      misfit: false,
      empty: false,
    });
  });

  it("a filter without a class never gives a sentence", () => {
    const lists = { here: ["binary_sensor.fitting_group", "binary_sensor.mixed_group"] };

    expect(notes(lists, anyBinary)).toEqual({ fit: false, misfit: false, empty: false });
  });

  it("reads the entity filter of a target, and never counts a device or an area row", () => {
    expect(notes({ here: ["binary_sensor.fitting_group"] }, motionTarget).fit).toBe(true);
    expect(
      groupNotesOf({
        candidates: {
          // Rows of another kind that happen to share the ID of a group
          here: [
            row("binary_sensor.fitting_group", { isDevice: true }),
            row("binary_sensor.fitting_group", { isArea: true }),
          ],
          loose: [],
          others: [row("binary_sensor.mixed_group", { isDevice: true })],
        },
        ingredient: motionTarget,
        home,
      }),
    ).toEqual({ fit: false, misfit: false, empty: false });
  });

  it("leaves out a row the home does not know", () => {
    expect(notes({ here: ["binary_sensor.ghost"], others: ["binary_sensor.ghost"] })).toEqual({
      fit: false,
      misfit: false,
      empty: false,
    });
  });
});
