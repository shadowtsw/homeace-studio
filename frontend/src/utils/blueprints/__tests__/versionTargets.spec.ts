import { describe, expect, it } from "vitest";

import { makeSlot } from "@/core/blueprints/recipe/ownEdit";
import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "@/core/blueprints/recipe/recipe";
import type { OwnVersionRow } from "@/services/blueprintsService";

import { isBehind, planNotices, sameNotices } from "../planNotices";
import {
  TARGET_HINT,
  changesSince,
  emptiedPlaces,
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

  // Fund 93: HA would not set it up, but every HA version brings new kinds: said, never held back
  it("says a kind of selector HA does not know and still picks the row", () => {
    const rows = targetRows({
      plan: [{ entityId: "script.a", missing: [], unused: [], unknownKinds: ["nope"], number: 1 }],
      next: v3,
      before: () => v1,
      running: new Set(),
    });

    expect(rows[0]?.hints).toEqual([{ kind: TARGET_HINT.unknownKind, names: ["nope"] }]);
    expect(rows[0]?.canPick).toBe(true);
    expect(startPicks(rows)).toEqual(new Set(["script.a"]));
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

  it("warns when own steps ask for an ID the new version no longer has (Session 140)", () => {
    const after = ingredient("after", "Danach");
    const rows = targetRows({
      plan: [
        {
          entityId: "automation.heizung_bad",
          missing: [],
          unused: [],
          lostAsks: [{ key: "after", ids: ["fenster_auf"] }],
          number: 1,
        },
      ],
      next: recipe(after),
      before: () => recipe(after),
      running: new Set(),
    });

    expect(rows[0]?.hints).toEqual([
      { kind: TARGET_HINT.lostAsks, names: ["Danach"], ids: ["fenster_auf"] },
    ]);
    // It can be picked, but is not at the start: left alone it keeps its steps running
    expect(rows[0]?.canPick).toBe(true);
    expect(startPicks(rows).size).toBe(0);
  });

  it("keeps only values for ingredients the new version still has", () => {
    expect(valuesFor({ door: "binary_sensor.tuer", delay: 5 }, v3)).toEqual({
      door: "binary_sensor.tuer",
    });
  });
});

describe("a new empty place where fixed steps were (0.17-Fund 15)", () => {
  // oxlint-disable-next-line unicorn/no-thenable
  const branch = { if: [], then: [{ event: "a" }, { event: "b" }] };
  const v1 = { ...recipe(), flow: { actions: [branch] } } as Recipe;
  const v2 = (wanted: { from: number; count: number; keepSteps?: boolean }): Recipe => {
    const made = makeSlot(v1, { listPath: "actions.0.then", name: "Taste 1 kurz", ...wanted });
    if (!made.isOk) throw new Error(made.problem);
    return made.recipe;
  };
  const rowsFor = (next: Recipe) =>
    targetRows({
      plan: [{ entityId: "automation.taste", missing: [], unused: [], number: 1 }],
      next,
      before: () => v1,
      running: new Set(),
    });

  it("B (empty): says the fixed steps stop there and does not pick the row at the start", () => {
    const rows = rowsFor(v2({ from: 0, count: 2 }));
    expect(rows[0]?.hints).toEqual([{ kind: TARGET_HINT.emptiedSteps, names: ["Taste 1 kurz"] }]);
    expect(startPicks(rows).size).toBe(0);
  });

  it("A (added next to the steps) and C (steps as the default) take nothing away", () => {
    expect(emptiedPlaces(v2({ from: 2, count: 0 }), v1)).toEqual([]);
    expect(emptiedPlaces(v2({ from: 0, count: 2, keepSteps: true }), v1)).toEqual([]);
    expect(rowsFor(v2({ from: 2, count: 0 }))[0]?.hints).toEqual([{ kind: TARGET_HINT.fits }]);
  });

  it("a default of one formula as text is not empty (Session 110, finding 1)", () => {
    const next = v2({ from: 0, count: 2 });
    const ingredients = next.ingredients.map((item) =>
      item.field === "slot" ? { ...item, default: ["{{ is_state('sun.sun', 'on') }}"] } : item,
    );
    expect(emptiedPlaces({ ...next, ingredients }, v1)).toEqual([]);
  });

  it("a place the old version had already is no news", () => {
    const next = v2({ from: 0, count: 2 });
    expect(emptiedPlaces(next, next)).toEqual([]);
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
    isUnreadable: false,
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
    // A file broken outside: said before saving (review 16.12., finding 16)
    expect(planNotices({ plan: { ...plan, isUnreadable: true }, t })[0]?.kind).toBe("unreadable");
    expect(sameNotices(notices, notices.slice(1))).toBe(false);
    expect(sameNotices([], [])).toBe(true);
  });

  it("says names HA does not know in a trigger, without stopping the save (0.17.3, Fund 101)", () => {
    const nameHints = [
      { name: "vacation", path: "triggers.0", kind: "template", fails: false },
      { name: "limit", path: "triggers.1", kind: "template", fails: true },
      { name: "vacation", path: "triggers.1", kind: "template", fails: false },
    ];
    const notices = planNotices({ plan: { ...plan, nameHints }, t });

    expect(notices.map((notice) => [notice.kind, notice.text])).toEqual([
      [
        "names",
        `blueprints.own.nameHintEmpty {"name":"vacation"} blueprints.own.nameHintFails {"name":"limit"}`,
      ],
    ]);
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
