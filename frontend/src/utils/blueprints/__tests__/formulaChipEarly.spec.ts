import { describe, expect, it } from "vitest";

import type { BlockChip } from "@/types/flowChips";
import { formulaChip } from "@/utils/blueprints/formulaInputs";

const TEXT = "{{ states('sensor.temp') | float < limit }}";
const chipAt = (path: (string | number)[]): BlockChip => ({
  kind: "value",
  text: TEXT,
  edit: { path, title: "Formel", editor: { type: "template" }, value: TEXT, isRemovable: false },
});
const variablesAt = (path: (string | number)[]) =>
  formulaChip({
    chip: chipAt(path),
    byVariable: new Map([["limit", "limit"]]),
    names: { limit: "Grenze" },
  }).edit?.variables;

describe("a formula a trigger computes before `variables` exist (0.17.3, Fund 84)", () => {
  it("is marked early in the triggers, with the ingredient's name", () => {
    expect(variablesAt(["triggers", 0, "value_template"])).toEqual({
      names: new Map([["limit", "Grenze"]]),
      isEarly: true,
    });
    expect(variablesAt(["trigger", 1, "value_template"])?.isEarly).toBe(true);
  });

  it("is not in the conditions and actions, which `variables` already reach", () => {
    expect(variablesAt(["conditions", 0, "value_template"])?.isEarly).toBe(false);
    expect(variablesAt(["actions", 2, "wait_template"])?.isEarly).toBe(false);
  });
});
