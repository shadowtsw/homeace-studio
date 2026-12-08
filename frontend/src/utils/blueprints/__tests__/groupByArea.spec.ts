import { describe, expect, it } from "vitest";

import { groupByArea, type FillRow } from "../fillCandidates";

const row = (id: string, areaId: string | null): FillRow => ({
  id,
  name: id,
  areaId,
  isDevice: false,
});
const NAMES: Record<string, string> = { kitchen: "Küche", bath: "Bad", hall: "Flur" };
const nameOf = (areaId: string) => NAMES[areaId] ?? areaId;

describe("groupByArea (0.17-Fund 5)", () => {
  const rows = [
    row("binary_sensor.hall_motion", "hall"),
    row("binary_sensor.loose", null),
    row("binary_sensor.kitchen_a", "kitchen"),
    row("binary_sensor.bath", "bath"),
    row("binary_sensor.kitchen_b", "kitchen"),
  ];

  it("puts the new entry's area first, the others by name, no area last", () => {
    const groups = groupByArea({ rows, firstAreaId: "kitchen", nameOf });
    expect(groups.map((group) => group.areaId)).toEqual(["kitchen", "bath", "hall", null]);
    expect(groups[0]?.rows.map((item) => item.id)).toEqual([
      "binary_sensor.kitchen_a",
      "binary_sensor.kitchen_b",
    ]);
  });

  it("sorts by name only when the new entry has no area", () => {
    const groups = groupByArea({ rows, firstAreaId: null, nameOf });
    expect(groups.map((group) => group.areaId)).toEqual(["bath", "hall", "kitchen", null]);
  });
});
