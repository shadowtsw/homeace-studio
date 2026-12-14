import { describe, expect, it } from "vitest";

import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "@/core/blueprints/recipe";
import type { OwnVersionRow } from "@/services/blueprintsService";

import {
  TARGET_HINT,
  changesSince,
  isBehind,
  planNotices,
  sameNotices,
  startPicks,
  targetRows,
  valuesFor,
} from "../versionTargets";

const ingredient = (key: string, name: string): Ingredient =>
  ({ key, name, role: INGREDIENT_ROLE.required }) as Ingredient;
const recipe = (...ingredients: Ingredient[]): Recipe => ({ ingredients }) as Recipe;

const version = (number: number, note: string): OwnVersionRow => ({
  number,
  at: "2026-12-08T10:00:00Z",
  note,
  path: null,
  users: [],
});

describe("version targets", () => {
  const v1 = recipe(ingredient("door", "Tür"), ingredient("delay", "Wartezeit"));
  const v3 = recipe(ingredient("door", "Tür"), ingredient("lamp", "Lampe"));

  it("names a missing required value with the new version's words and never picks it", () => {
    const rows = targetRows({
      plan: [{ entityId: "automation.bad", missing: ["lamp"], unused: [], number: 1 }],
      next: v3,
      before: () => v1,
      running: new Set(),
    });

    expect(rows).toEqual([
      {
        entityId: "automation.bad",
        from: 1,
        hints: [{ kind: TARGET_HINT.missing, names: ["Lampe"] }],
        canPick: false,
      },
    ]);
    expect(startPicks(rows).size).toBe(0);
  });

  it("names an own value that loses its effect with the old version's words", () => {
    const rows = targetRows({
      plan: [{ entityId: "automation.flur", missing: [], unused: ["delay"], number: 1 }],
      next: v3,
      before: (number) => (number === 1 ? v1 : null),
      running: new Set(["automation.flur"]),
    });

    expect(rows[0]?.hints).toEqual([
      { kind: TARGET_HINT.unused, names: ["Wartezeit"] },
      { kind: TARGET_HINT.running },
    ]);
    expect(rows[0]?.canPick).toBe(true);
  });

  it("says it fits when there is nothing to look at, and picks it at the start", () => {
    const rows = targetRows({
      plan: [{ entityId: "automation.ok", missing: [], unused: [], number: 2 }],
      next: v3,
      before: () => null,
      running: new Set(),
    });

    expect(rows[0]?.hints).toEqual([{ kind: TARGET_HINT.fits }]);
    expect([...startPicks(rows)]).toEqual(["automation.ok"]);
  });

  it("keeps an unknown key as it is when a recipe cannot be read", () => {
    const rows = targetRows({
      plan: [{ entityId: "automation.x", missing: ["lamp"], unused: ["gone"], number: 1 }],
      next: null,
      before: () => null,
      running: new Set(),
    });

    expect(rows[0]?.hints).toEqual([
      { kind: TARGET_HINT.missing, names: ["lamp"] },
      { kind: TARGET_HINT.unused, names: ["gone"] },
    ]);
  });

  it("sums up what changed since a version, oldest first, without empty notes", () => {
    const versions = [
      version(1, "angelegt"),
      version(2, "Wartezeit 2 → 5 min"),
      version(3, " "),
      version(4, "Lampe neu"),
      version(5, "später"),
    ];

    expect(changesSince({ versions, from: 1, to: 4 })).toEqual([
      "Wartezeit 2 → 5 min",
      "Lampe neu",
    ]);
  });

  it("warns apart when own steps in a place would stop, and does not pick that row at the start", () => {
    const withSlot = recipe(ingredient("door", "Tür"), {
      ...ingredient("after", "Danach"),
      field: "slot",
    } as Ingredient);
    const rows = targetRows({
      plan: [
        { entityId: "automation.steps", missing: [], unused: ["after", "delay"], number: 1 },
        { entityId: "automation.plain", missing: [], unused: [], number: 1 },
      ],
      next: v3,
      before: () => recipe(...withSlot.ingredients, ingredient("delay", "Wartezeit")),
      running: new Set(),
    });

    expect(rows[0]?.hints).toEqual([
      { kind: TARGET_HINT.lostSteps, names: ["Danach"] },
      { kind: TARGET_HINT.unused, names: ["Wartezeit"] },
    ]);
    expect(rows[0]?.canPick).toBe(true);
    expect([...startPicks(rows)]).toEqual(["automation.plain"]);
  });

  it("keeps only values for ingredients the new version still has", () => {
    expect(valuesFor({ door: "binary_sensor.tuer", delay: 5 }, v3)).toEqual({
      door: "binary_sensor.tuer",
    });
  });
});

describe("plan notices (said before saving)", () => {
  const t = (key: string, params: Record<string, unknown>, plural?: number) =>
    `${key} ${JSON.stringify(params)}${plural === undefined ? "" : ` #${plural}`}`;
  const plan = {
    rows: [],
    next: 3,
    outside: null,
    dropping: [],
    current: 2,
    currentRecipe: null,
    fileHash: "now",
  };

  it("says nothing for a plain save or before the plan is there", () => {
    expect(planNotices({ plan, t })).toEqual([]);
    expect(planNotices({ plan: null, t })).toEqual([]);
  });

  it("names the outside version and the versions that drop, with a count for the plural", () => {
    const notices = planNotices({ plan: { ...plan, outside: 2, dropping: [1, 4] }, t });

    expect(notices.map((notice) => [notice.kind, notice.text])).toEqual([
      ["outside", `blueprints.versions.outsideChanged {"outside":2,"next":3}`],
      ["dropping", `blueprints.versions.dropping {"numbers":"1, 4","count":2} #2`],
    ]);
    expect(sameNotices(notices, notices.slice())).toBe(true);
    expect(sameNotices(notices, notices.slice(1))).toBe(false);
    expect(sameNotices([], [])).toBe(true);
  });

  it("says first that saving overwrites what the file holds since the draft started (R36-1/2)", () => {
    const notices = planNotices({ plan: { ...plan, outside: 2 }, t, baseHash: "before" });

    expect(notices.map((notice) => notice.kind)).toEqual(["behind", "outside"]);
    expect(notices[0]?.text).toBe("save.remoteChanged {}");
    expect(isBehind({ plan, baseHash: "now" })).toBe(false);
    // Unknown on either side (HA could not hand the file back, a draft before 0.17.0): nothing
    expect(isBehind({ plan: { ...plan, fileHash: null }, baseHash: "before" })).toBe(false);
    expect(isBehind({ plan, baseHash: null })).toBe(false);
    expect(isBehind({ plan: null, baseHash: "before" })).toBe(false);
  });
});
