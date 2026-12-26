import { describe, expect, it } from "vitest";

import type { Raw } from "@/core/blueprints/import/tree";
import { emptyRecipe, type Recipe } from "@/core/blueprints/recipe/recipe";
import type { UpdatePlanRow } from "@/types/ownPlan";

import { startPicks, targetRows } from "../versionTargets";

const recipe = (conditions: Raw[] = []): Recipe => ({
  ...emptyRecipe("automation"),
  flow: { triggers: [], conditions, actions: [] },
  ingredients: [
    {
      key: "lamp",
      name: "Lampe",
      description: "",
      selector: { kind: "entity", options: {} },
      field: "thing",
      role: "required",
      section: null,
    },
  ],
});
const UNFINISHED = recipe([{ condition: "template" }]);
const REASON = "conditions: required key not provided at '[0].value_template'";

function rowOf(row: Partial<UpdatePlanRow>, was: Recipe = recipe()) {
  const plan = { entityId: "automation.a", missing: [], unused: [], number: 7, ...row };
  const [found] = targetRows({
    plan: [plan],
    next: recipe(),
    before: () => was,
    running: new Set(),
  });
  if (!found) throw new Error("no row");
  return { ...found, isPicked: startPicks([found]).has("automation.a") };
}

describe("rows of automations Home Assistant does not load (0.17.2, Fund 74)", () => {
  it("one that stands still on an unfinished version goes along, whatever the user picks", () => {
    expect(rowOf({ stuck: REASON, refusal: null }, UNFINISHED)).toMatchObject({
      hints: [{ kind: "still", isUnfinished: true }],
      canPick: false,
      goesAlong: true,
      isPicked: true,
    });
    expect(rowOf({ stuck: REASON, refusal: null })).toMatchObject({
      hints: [{ kind: "still", isUnfinished: false }],
    });
  });

  it("goes along also when it lacks a value or HA refuses the new version; that is said", () => {
    expect(rowOf({ stuck: REASON, missing: ["lamp"] }, UNFINISHED)).toMatchObject({
      hints: [{ kind: "still" }, { kind: "stillMissing", names: ["Lampe"] }],
      isPicked: true,
    });
    expect(rowOf({ stuck: REASON, refusal: "actions: no" }, UNFINISHED)).toMatchObject({
      hints: [{ kind: "still" }, { kind: "stillRefused", reason: "actions: no" }],
      isPicked: true,
    });
  });

  it("one that runs now and would not with the new version stays where it is", () => {
    const row = rowOf({ stuck: null, refusal: "actions: no" });
    expect(row).toMatchObject({
      hints: [{ kind: "refused", reason: "actions: no" }],
      canPick: false,
      isPicked: false,
    });
    expect(row.goesAlong).toBeUndefined();
  });

  it("without HA's word everything is as before", () => {
    expect(rowOf({})).toMatchObject({ hints: [{ kind: "fits" }], canPick: true, isPicked: true });
    expect(rowOf({ missing: ["lamp"] })).toMatchObject({
      hints: [{ kind: "missing", names: ["Lampe"] }],
      canPick: false,
      isPicked: false,
    });
  });
});

describe("rows HomeAce holds back itself carry why (0.17.3, Fund 79)", () => {
  const why = { kind: "runSetting", setting: "max", value: "1", name: "Lampe" } as const;
  const refusal = "Lampe: max: value must be at least 2";

  it("a row that stays gets the run setting HA does not take", () => {
    expect(rowOf({ stuck: null, refusal, why })).toMatchObject({
      hints: [{ kind: "refused", reason: refusal, why }],
      canPick: false,
    });
  });

  it("one that stands still and would stay so says it as well", () => {
    expect(rowOf({ stuck: REASON, refusal, why }, UNFINISHED)).toMatchObject({
      hints: [{ kind: "still" }, { kind: "stillRefused", reason: refusal, why }],
    });
  });
});
