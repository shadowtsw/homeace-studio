import { emptyRecipe, type Recipe } from "../core/blueprints/recipe/recipe";
import { movePlanFor } from "./own/own-plan";
import { judgeUsers, planRowOf } from "./own/own-users";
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

const char = (code: number) => String.fromCharCode(code);
const BOM = char(0xfeff);
const NBSP = char(0xa0);
const NEL = char(0x85);

/**
 * Each value as HA 2026.12.3 answered it in its container: the automation's PLATFORM_SCHEMA and
 * the script's SCRIPT_ENTITY_SCHEMA called with it (Session 136, schema_probe.py).
 */
const MEASURED: Record<string, { taken: unknown[]; refused: unknown[] }> = {
  max_exceeded: {
    taken: ["silent", "Silent", "warning", "warn", "fatal", "notset", `${char(0x131)}nfo`],
    refused: ["quiet", " info", 5, true, null, ["info"]],
  },
  trace: {
    taken: [{}, 0, "5", " 7 ", 2.7, -0.5, true, false, "1_0", "-0", char(0x663), `${NEL}3`].map(
      (stored, index) => (index === 0 ? {} : { stored_traces: stored }),
    ),
    refused: [
      ...[-1, null, "-1", "2.0", "x", `${BOM}3`, [3]].map((stored) => ({ stored_traces: stored })),
      { foo: 1 },
      null,
      [],
      "5",
    ],
  },
  initial_state: {
    taken: [true, "on", "OFF", " yes ", "enable", "Disable", 0, 2.5, `${NBSP}on`],
    refused: ["maybe", "1.0", "", null, [], {}, `${BOM}on`],
  },
  icon: {
    taken: ["mdi:home", " mdi:home ", ":", ["mdi:x"], `mdi:a${BOM}b`],
    refused: ["mdi: home", "home", "", 5, true, null, { a: "b" }, `mdi:a${NBSP}b`, `mdi:a${NEL}b`],
  },
  fields: {
    taken: [
      {},
      { a: {} },
      { a: { name: "A" } },
      { a: { name: 5, example: 5, required: "yes", default: [1, 2] } },
      { a: { default: null } },
      { a: { selector: { text: {} } } },
      { a: { selector: { text: null } } },
      { a: { selector: { number: {} } } },
    ],
    refused: [
      null,
      [],
      "x",
      { a: 1 },
      { a: null },
      { a: [] },
      { a: { name: null } },
      { a: { name: ["x"] } },
      { a: { description: {} } },
      { a: { example: null } },
      { a: { nope: 1 } },
      { a: { advanced: "maybe" } },
      { a: { required: null } },
      { a: { selector: {} } },
      { a: { selector: null } },
      { a: { selector: "text" } },
      { a: { selector: { text: {}, number: {} } } },
      { a: { name: "A" }, b: 1 },
    ],
  },
};

describe("the other keys beside the steps the way HA takes them (0.17.3, Fund 93)", () => {
  it.each(Object.entries(MEASURED))("%s: refuses exactly what HA refuses", (setting, measured) => {
    const flow = recipe({});
    for (const value of measured.taken) {
      expect([value, runSettingIn(flow, { [setting]: value })]).toEqual([value, null]);
    }
    for (const value of measured.refused) {
      expect([value, runSettingIn(flow, { [setting]: value })]).toEqual([
        value,
        expect.objectContaining({ setting, name: "Hall light" }),
      ]);
    }
  });

  it("leaves which kinds of selector there are, and what each takes, to HA", () => {
    // HA refuses both, but its list of kinds grows with each version: never stricter than HA
    for (const selector of [{ nope: {} }, { text: { nope: 1 } }]) {
      expect(runSettingIn(recipe({}), { fields: { a: { selector } } })).toBeNull();
    }
  });

  it("reads a text number the way Python's int() does, without the byte order mark", () => {
    expect(isRunMax(`${BOM}3`)).toBe(false);
    expect(isRunMax(`${NEL}3${NEL}`)).toBe(true);
  });

  it("names the ingredient where it stands, with the place below the setting", () => {
    const traced = recipe({ trace: { stored_traces: { "!input": "runs" } } });
    expect(runSettingIn(traced, { trace: { stored_traces: -1 } })).toEqual({
      setting: "trace",
      value: "stored_traces: -1",
      name: "Max runs",
    });
    const asked = recipe({
      fields: { who: { name: { "!input": "how" }, selector: { text: {} } } },
    });
    expect(runSettingIn(asked, { fields: { who: { name: null, selector: {} } } })).toEqual({
      setting: "fields",
      value: "who.name: null",
      name: "Mode",
    });
    expect(runSettingIn(asked, { fields: { who: { name: "Who", selector: {} } } })).toEqual({
      setting: "fields",
      value: "who.selector: {}",
      name: "Hall light",
    });
    expect(
      runSettingIn(recipe({ max_exceeded: { "!input": "how" } }), { max_exceeded: "quiet" }),
    ).toMatchObject({ value: "quiet", name: "Mode" });
  });

  it("answers a write with the sentence of the setting, and the move dialog says why", () => {
    const messages = {
      max_exceeded: ["quiet", "BLUEPRINT_RUN_MAX_EXCEEDED_INVALID"],
      trace: [{ stored_traces: -1 }, "BLUEPRINT_TRACE_INVALID"],
      initial_state: ["maybe", "BLUEPRINT_INITIAL_STATE_INVALID"],
      icon: [5, "BLUEPRINT_ICON_INVALID"],
      fields: [null, "BLUEPRINT_FIELDS_INVALID"],
    };
    for (const [setting, [value, message]] of Object.entries(messages)) {
      const found = silentRefusalOf(recipe({ [setting]: value }), {});
      if (!found) throw new Error(`${setting} not found`);
      expect(silentRefusalError(found).getResponse()).toMatchObject({ message });
    }
    expect(movePlanFor(recipe({ initial_state: "maybe" }), {})).toMatchObject({
      refusal: "Hall light: initial_state: invalid boolean value",
      why: { kind: "runSetting", setting: "initial_state", value: "maybe", name: "Hall light" },
    });
  });
});

describe("a kind of selector HA does not know in a script's fields (0.17.3, Fund 93)", () => {
  const script = (fields: unknown): Recipe => ({
    ...recipe({}),
    domain: "script",
    flow: { sequence: [], fields },
  });
  const nope = { who: { name: "Who", selector: { nope: {} } } };

  it("is said in the move row and goes along: no refusal, nothing held back", () => {
    expect(movePlanFor(script(nope), {})).toEqual({
      missing: [],
      unused: [],
      unknownKinds: ["nope"],
      refusal: null,
    });
    expect(silentRefusalOf(script(nope), {})).toBeNull();
    expect(movePlanFor(script({ who: { selector: { text: {} } } }), {})).not.toHaveProperty(
      "unknownKinds",
    );
  });

  it("is said in the save dialog's row, with or without asking HA", async () => {
    const useOf = () =>
      Promise.resolve({ kind: "script", input: {}, stored: {}, path: "homeace/a.yaml" });
    const users = await judgeUsers({
      users: ["script.a"],
      path: "homeace/a.yaml",
      next: script(nope),
      now: null,
      useOf: useOf as never,
      checks: null,
    });
    const [user] = users;
    if (!user) throw new Error("no row");
    expect(planRowOf(user, { isAsked: false })).toEqual({
      entityId: "script.a",
      missing: [],
      unused: [],
      unknownKinds: ["nope"],
    });
    expect(planRowOf(user, { isAsked: true })).toMatchObject({
      unknownKinds: ["nope"],
      refusal: null,
    });
  });
});
