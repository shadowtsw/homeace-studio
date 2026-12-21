import { emptyRecipe, type Recipe } from "../core/blueprints/recipe/recipe";
import { movePlanFor } from "./own/own-plan";
import { isRunMax, runSettingIn } from "./run-settings";
import { silentRefusalError, silentRefusalOf } from "./silent-refusals";

/** "Hall light" whose `max` comes from the ingredient "Max runs", `mode` fixed or from "Mode". */
const recipe = (flow: Record<string, unknown>): Recipe => ({
  ...emptyRecipe("automation"),
  name: "Hall light",
  ingredients: ["runs", "how"].map((key) => ({
    key,
    name: key === "runs" ? "Max runs" : "Mode",
    description: "",
    selector: { kind: key === "runs" ? "number" : "text", options: {} },
    field: key === "runs" ? "number" : "text",
    role: "optional",
    default: key === "runs" ? 3 : "queued",
    section: null,
  })),
  flow: { triggers: [], actions: [], ...flow },
});
const fromInputs = recipe({ mode: { "!input": "how" }, max: { "!input": "runs" } });

describe("mode and max the way HA takes them (0.17.3, Fund 79)", () => {
  it("takes max as a whole number from 2 on, like HA's Coerce(int) and Range(min=2)", () => {
    // Each answer as HA 2026.12.3 gave it in its container (make_script_schema)
    for (const value of [2, "3", " 3 ", 2.7, "2_0", "+2", "\u0663"]) {
      expect(isRunMax(value)).toBe(true);
    }
    for (const value of [1, 1.9, "3.0", true, false, null, "{{ 3 }}", [3], "", "2__0", "-3"]) {
      expect(isRunMax(value)).toBe(false);
    }
    // Python's strip() takes the separators FS to US and NEL as space as well
    for (const code of [0x1c, 0x1f, 0x85]) {
      expect(isRunMax(`${String.fromCharCode(code)}4${String.fromCharCode(code)}`)).toBe(true);
    }
  });

  it("names the ingredient that gives it, the blueprint for a fixed value or the automation's own", () => {
    expect(runSettingIn(fromInputs, { max: 1 })).toEqual({
      setting: "max",
      value: "1",
      name: "Max runs",
    });
    expect(runSettingIn(fromInputs, { mode: "sometimes" })).toMatchObject({ name: "Mode" });
    expect(runSettingIn(recipe({ max: 1 }), { max: 1 })).toMatchObject({ name: "Hall light" });
    expect(runSettingIn(fromInputs, { max: 1 }, { max: 1 })).toMatchObject({ name: "Hall light" });
  });

  it("leaves HA's own modes and no setting at all alone; a mode is written exactly so", () => {
    for (const mode of ["single", "restart", "queued", "parallel"]) {
      expect(runSettingIn(fromInputs, { mode, max: 10 })).toBeNull();
    }
    expect(runSettingIn(fromInputs, {})).toBeNull();
    expect(runSettingIn(fromInputs, { mode: "Queued" })).toMatchObject({ value: "Queued" });
    expect(runSettingIn(fromInputs, { mode: null })).toMatchObject({ value: "null" });
  });

  it("finds it in the values of an automation, with its own keys on top", () => {
    expect(silentRefusalOf(fromInputs, { runs: 1 })).toMatchObject({ kind: "runSetting" });
    expect(silentRefusalOf(fromInputs, { runs: 4 })).toBeNull();
    // The automation's own `max` wins in HA
    expect(silentRefusalOf(fromInputs, { runs: 1 }, { max: 5 })).toBeNull();
    expect(silentRefusalOf(fromInputs, {})).toBeNull();
  });

  it("answers a write with the sentence of the setting, and the move dialog says why", () => {
    const max = silentRefusalOf(fromInputs, { runs: 1 });
    const mode = silentRefusalOf(fromInputs, { how: "sometimes" });
    if (!max || !mode) throw new Error("not found");
    expect(silentRefusalError(max).getResponse()).toEqual({
      message: "BLUEPRINT_RUN_MAX_INVALID",
      params: { name: "Max runs", value: "1" },
    });
    expect(silentRefusalError(mode).getResponse()).toMatchObject({
      message: "BLUEPRINT_RUN_MODE_INVALID",
    });
    expect(movePlanFor(fromInputs, { runs: 1 })).toEqual({
      missing: [],
      unused: [],
      refusal: "Max runs: max: value must be at least 2",
      why: { kind: "runSetting", setting: "max", value: "1", name: "Max runs" },
    });
  });
});
