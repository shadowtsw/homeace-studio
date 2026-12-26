import { BadRequestException, Logger } from "@nestjs/common";

import type { Raw } from "../core/blueprints/import/tree";
import { emptyRecipe, type Recipe } from "../core/blueprints/recipe/recipe";
import { HaCommandError } from "../ha/ha-command.error";
import { HaTimeoutError } from "../ha/ha-timeout.error";
import { FlowCheckService } from "./flow-check.service";
import type { BlueprintRepository, ListVerdict } from "./repositories/blueprint.repository";

const TRIGGER = { trigger: "time", at: "07:00:00" };
const LIGHT = { action: "light.turn_on" };
const TAKEN = { valid: true, error: null };
const REASON = "required key not provided at '[0].value_template'";

/** The service on an HA that gives this answer to `validate_config`. */
function setup(answer: Record<string, ListVerdict> | Error = {}) {
  const asked = jest.fn<Promise<Record<string, ListVerdict>>, [object]>(() =>
    answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer),
  );
  const haVersion = jest.fn(() => Promise.resolve("2026.12.3"));
  const repository = { validate: asked, haVersion } as unknown as BlueprintRepository;
  return { service: new FlowCheckService(repository), asked, haVersion };
}

const recipe = (flow: Raw, more: Partial<Recipe> = {}): Recipe => ({
  ...emptyRecipe("automation"),
  name: "Hall light",
  flow,
  ...more,
});
const plain = recipe({ triggers: [TRIGGER], actions: [LIGHT] });
const automation = { domain: "automation" as const, values: {} };
const script = { domain: "script" as const, values: {} };
const invalid = () => new BadRequestException({ message: "FLOW_INVALID", params: { reason: "x" } });
const answerOf = (error: unknown) => (error as BadRequestException).getResponse();

beforeEach(() => {
  jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("asking Home Assistant before a flow is written (0.17.2, Fund 74)", () => {
  it("names the list and HA's reason", async () => {
    const { service } = setup({ triggers: TAKEN, conditions: { valid: false, error: REASON } });
    await expect(service.refusalOf({ ...automation, recipe: plain })).resolves.toBe(
      `conditions: ${REASON}`,
    );
  });

  it("calls a script's list by the name it has there", async () => {
    const { service, asked } = setup({ actions: { valid: false, error: REASON } });
    const flow = { ...script, recipe: { ...recipe({ sequence: [LIGHT] }), domain: script.domain } };

    await expect(service.refusalOf(flow)).resolves.toBe(`sequence: ${REASON}`);
    expect(asked).toHaveBeenCalledWith({ actions: [LIGHT] });
  });

  it("has the flow's variables checked as well, at the end of its actions", async () => {
    const { service, asked } = setup({ actions: TAKEN });
    const flow = { ...plain.flow, variables: { a: "{{ 1 }}" } };

    await expect(service.refusalOf({ ...automation, recipe: recipe(flow) })).resolves.toBeNull();
    expect(asked).toHaveBeenCalledWith({
      triggers: [TRIGGER],
      actions: [LIGHT, { variables: { a: "{{ 1 }}" } }],
    });
  });

  it("does not ask about a flow without its steps, or without a value it needs", async () => {
    const { service, asked } = setup();
    const motion = {
      key: "motion",
      name: "Motion",
      description: "",
      selector: { kind: "entity", options: {} },
      field: "thing" as const,
      role: "required" as const,
      section: null,
    };
    const needing = recipe(plain.flow, { ingredients: [motion] });

    await expect(
      service.refusalOf({ ...automation, recipe: recipe({ triggers: [TRIGGER] }) }),
    ).resolves.toBe("actions: required key not provided");
    await expect(service.refusalOf({ ...automation, recipe: needing })).resolves.toBe(
      "Missing input motion",
    );
    expect(asked).not.toHaveBeenCalled();
  });

  it("asks about a list that is left empty (`actions:`) like HA reads it", async () => {
    const { service, asked } = setup();
    const empty = recipe({ triggers: [TRIGGER], conditions: null, actions: null });

    await expect(service.refusalOf({ ...automation, recipe: empty })).resolves.toBeNull();
    expect(asked).toHaveBeenCalledWith({ triggers: [TRIGGER], conditions: [], actions: [] });
  });

  it("refuses a formula HA cannot compute while it sets up the triggers (Fund 77)", async () => {
    const { service } = setup();
    const limit = {
      key: "limit",
      name: "Limit",
      description: "",
      selector: { kind: "number", options: {} },
      field: "number" as const,
      role: "optional" as const,
      default: 50,
      section: null,
    };
    const askedWith = (value: unknown, isTriggerVariable = true) =>
      service.refusalOf({
        ...automation,
        values: { limit: value },
        recipe: recipe(plain.flow, {
          ingredients: [{ ...limit, bridges: [{ variable: "limit", isTriggerVariable }] }],
        }),
      });
    const said = (name: string) => `Limit: Use of '${name}' is not supported in limited templates`;

    await expect(askedWith("{{ states('input_number.x') | float(0) }}")).resolves.toBe(
      said("states"),
    );
    // A variable read only after the trigger takes every formula (more: trigger-variables.spec.ts)
    await expect(askedWith(30)).resolves.toBeNull();
    await expect(askedWith("{{ states('input_number.x') }}", false)).resolves.toBeNull();
  });

  it("takes a flow HA's check fell over as refused, and no answer as not checked", async () => {
    const crashed = setup(new HaCommandError("unknown_error", "Unknown error"));
    await expect(crashed.service.refusalOf({ ...automation, recipe: plain })).resolves.toBe(
      "actions: Unknown error",
    );
    const silent = setup(new HaTimeoutError("validate_config"));
    await expect(silent.service.refusalOf({ ...automation, recipe: plain })).rejects.toMatchObject({
      status: 503,
      response: { message: "BLUEPRINT_NOT_CHECKED" },
    });
  });
});

describe("why HA refused a flow made from a blueprint (0.17.2, Fund 74)", () => {
  it("names the blueprint and its step that is not filled in", async () => {
    const { service, asked } = setup();
    const unfinished = recipe({ ...plain.flow, conditions: [{ condition: "template" }] });
    const said = await service.explain({ ...automation, error: invalid(), recipe: unfinished });

    expect(answerOf(said)).toEqual({
      message: "BLUEPRINT_VERSION_UNFINISHED",
      params: { name: "Hall light", step: "template", section: "condition" },
    });
    expect(asked).not.toHaveBeenCalled();
  });

  it("does not ask to fill in a blueprint from outside, which HomeAce cannot change (0.17.3, Fund 83)", async () => {
    const { service } = setup();
    const unfinished = recipe({ ...plain.flow, triggers: [{ trigger: "numeric_state" }] });
    const explain = (path: string) =>
      service.explain({ ...automation, error: invalid(), recipe: unfinished, path });

    expect(answerOf(await explain("forum/heat.yaml"))).toEqual({
      message: "BLUEPRINT_FOREIGN_UNFINISHED",
      params: { name: "Hall light", step: "numeric_state", section: "trigger" },
    });
    expect(answerOf(await explain("homeace/heat.yaml"))).toMatchObject({
      message: "BLUEPRINT_VERSION_UNFINISHED",
    });
  });

  it("else says HA's reason for the filled-in flow instead of `use_blueprint`", async () => {
    const { service } = setup({ conditions: { valid: false, error: REASON } });
    const said = await service.explain({ ...automation, error: invalid(), recipe: plain });

    expect(answerOf(said)).toEqual({
      message: "FLOW_INVALID",
      params: { reason: `conditions: ${REASON}` },
    });
  });

  it("a blueprint for a newer Home Assistant comes first", async () => {
    const { service, haVersion } = setup();
    haVersion.mockResolvedValue("2025.8.0");
    const newer = recipe({ conditions: [{ condition: "template" }] }, { minVersion: "2026.4.0" });
    const said = await service.explain({ ...automation, error: invalid(), recipe: newer });

    expect(answerOf(said)).toMatchObject({ message: "BLUEPRINT_NEEDS_NEWER_HA" });
  });

  it("every other error stays as it is, also when HA takes the flow or is silent now", async () => {
    const gone = new Error("gone");
    const error = invalid();
    const flow = { ...automation, recipe: plain };

    await expect(setup().service.explain({ ...flow, error: gone })).resolves.toBe(gone);
    await expect(setup({ actions: TAKEN }).service.explain({ ...flow, error })).resolves.toBe(
      error,
    );
    const silent = setup(new HaTimeoutError("validate_config"));
    await expect(silent.service.explain({ ...flow, error })).resolves.toBe(error);
  });
});
