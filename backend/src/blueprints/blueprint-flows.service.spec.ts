import {
  BadRequestException,
  ConflictException,
  Logger,
  UnprocessableEntityException,
} from "@nestjs/common";

import { DEMO_HA_VERSION } from "../demo/demo.constants";
import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { FIELD_KIND } from "../core/blueprints/import/blueprintFormat";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import type { EditorService } from "../editor/editor.service";
import { FlowWriteGate } from "../editor/flow-write-gate";
import type { FlowsService } from "../editor/flows.service";
import type { EntriesService } from "../entries/entries.service";
import { HaTimeoutError } from "../ha/ha-timeout.error";
import { HaUnreachableError } from "../ha/ha-unreachable.error";
import { HA_COMMAND, HA_REST_PATH } from "../ha/ha.constants";
import type { HaEntityRegistryEntry } from "../ha/ha.types";
import { HomeFactsService } from "../lookups/home-facts.service";
import { BlueprintFlowsService } from "./blueprint-flows.service";
import { BlueprintsService } from "./blueprints.service";
import { FlowCheckService } from "./flow-check.service";
import { runCheck } from "./check/blueprint-check";
import { BlueprintCheckerService } from "./check/blueprint-checker.service";
import { HaBlueprintRepository } from "./repositories/ha-blueprint.repository";
import { MemoryOwnHistoryRepository } from "./repositories/memory-own-history.repository";
import { OwnLocksService } from "./own/own-locks.service";

const PATH = "demo/light_on_motion.yaml";
const MOTION = "binary_sensor.terrace_motion";
const LIGHT = { entity_id: ["light.terrace"] };

function setup() {
  const fake = new FakeHa(createDemoHome());
  const ha = new DemoHaConnectionService(fake);
  // The check in-process; the JSON copy stands for the worker's (blueprints.service.spec.ts)
  const checker = new BlueprintCheckerService(({ request }) =>
    Promise.resolve(runCheck(JSON.parse(JSON.stringify(request)) as typeof request)),
  );
  const repository = new HaBlueprintRepository(ha);
  const blueprints = new BlueprintsService(repository, checker);
  const flows = { create: jest.fn().mockResolvedValue({ entityId: "automation.new" }) };
  const editor = {
    getBlueprintUse: jest.fn().mockResolvedValue({ kind: "automation", path: PATH, input: {} }),
    saveBlueprintInput: jest.fn().mockResolvedValue(undefined),
  };
  const entries = {
    update: jest.fn().mockResolvedValue({}),
    runAction: jest.fn().mockResolvedValue(undefined),
  };
  const service = new BlueprintFlowsService(
    blueprints,
    new HomeFactsService(ha),
    flows as unknown as FlowsService,
    editor as unknown as EditorService,
    entries as unknown as EntriesService,
    new FlowCheckService(repository),
    new OwnLocksService(
      new MemoryOwnHistoryRepository(),
      editor as unknown as EditorService,
      new FlowWriteGate(),
    ),
  );
  return { ha, rest: new DemoHaRestService(fake), service, flows, editor, entries, repository };
}

/** A recipe whose only ingredients are places for own steps, by key and selector. */
const placesRecipe = (places: Record<string, string>): Recipe =>
  ({
    domain: "automation",
    sections: [],
    flow: {},
    ingredients: Object.entries(places).map(([key, kind]) => ({
      key,
      name: key,
      description: "",
      selector: { kind, options: {} },
      field: FIELD_KIND.slot,
      role: "optional",
      section: null,
      default: [],
    })),
  }) as unknown as Recipe;

async function errorOf(run: Promise<unknown>): Promise<unknown> {
  try {
    await run;
  } catch (error) {
    return error;
  }
  throw new Error("did not throw");
}

describe("BlueprintFlowsService", () => {
  it("saves a formula as text in a place for conditions, not in one for steps (Session 110)", async () => {
    const { service, editor } = setup();
    jest
      .spyOn(service, "recipeOf")
      .mockResolvedValue(placesRecipe({ only_if: "condition", after: "action" }));
    const formula = "{{ is_state('sun.sun', 'above_horizon') }}";
    const night = { condition: "state", entity_id: "input_boolean.night", state: "off" };
    const change = (values: Record<string, unknown>) =>
      service.changeValues({ entityId: "automation.x", values });

    await change({ only_if: [night, formula] });
    expect(editor.saveBlueprintInput).toHaveBeenCalledWith(
      expect.objectContaining({ input: { only_if: [night, formula] } }),
    );
    expect(await errorOf(change({ after: [formula] }))).toBeInstanceOf(BadRequestException);
  });

  it("refuses a helper's value a trigger reads, by making and by changing it (0.17.2, Fund 77)", async () => {
    const { service, editor, flows } = setup();
    const read = placesRecipe({ limit: "number" });
    const [limit] = read.ingredients;
    limit.field = FIELD_KIND.number;
    limit.bridges = [{ variable: "limit", isTriggerVariable: true }];
    jest.spyOn(service, "recipeOf").mockResolvedValue(read);
    const values = { limit: "{{ states('input_number.x') | float(0) }}" };
    const refused = { message: "BLUEPRINT_VALUE_FIXED_ONLY", params: { name: "limit" } };

    const changed = await errorOf(service.changeValues({ entityId: "automation.x", values }));
    expect(changed).toMatchObject({ status: 422, response: refused });
    const made = await errorOf(
      service.create({ domain: "automation", path: PATH, name: "New", values }),
    );
    expect(made).toMatchObject({ status: 422, response: refused });
    expect(editor.saveBlueprintInput).not.toHaveBeenCalled();
    expect(flows.create).not.toHaveBeenCalled();

    await service.changeValues({ entityId: "automation.x", values: { limit: 30 } });
    expect(editor.saveBlueprintInput).toHaveBeenCalledTimes(1);
  });

  it("refuses a max HA does not take before anything is made or saved (0.17.3, Fund 79)", async () => {
    const { service, editor, flows } = setup();
    const read = placesRecipe({ runs: "number" });
    const [runs] = read.ingredients;
    runs.field = FIELD_KIND.number;
    read.flow = { triggers: [], actions: [], mode: "queued", max: { "!input": "runs" } };
    jest.spyOn(service, "recipeOf").mockResolvedValue(read);
    const refused = {
      message: "BLUEPRINT_RUN_MAX_INVALID",
      params: { name: "runs", value: "1" },
    };

    const made = service.create({
      domain: "automation",
      path: PATH,
      name: "New",
      values: { runs: 1 },
    });
    expect(await errorOf(made)).toMatchObject({ status: 422, response: refused });
    const changed = service.changeValues({ entityId: "automation.x", values: { runs: 1 } });
    expect(await errorOf(changed)).toMatchObject({ status: 422, response: refused });
    expect(flows.create).not.toHaveBeenCalled();
    expect(editor.saveBlueprintInput).not.toHaveBeenCalled();

    await service.changeValues({ entityId: "automation.x", values: { runs: 2 } });
    expect(editor.saveBlueprintInput).toHaveBeenCalledTimes(1);
  });

  it("takes a helper when the automation's own trigger_variables replace the blueprint's (0.17.3, Fund 87)", async () => {
    const { service, editor } = setup();
    const read = placesRecipe({ limit: "number" });
    const [limit] = read.ingredients;
    limit.field = FIELD_KIND.number;
    limit.bridges = [{ variable: "limit", isTriggerVariable: true }];
    jest.spyOn(service, "recipeOf").mockResolvedValue(read);
    // Written by hand into the automation's YAML: HA takes it in place of the blueprint's
    const stored = { use_blueprint: { path: PATH, input: {} }, trigger_variables: { limit: 40 } };
    editor.getBlueprintUse.mockResolvedValue({ kind: "automation", path: PATH, input: {}, stored });
    const values = { limit: "{{ states('input_number.x') | float(0) }}" };

    await service.changeValues({ entityId: "automation.x", values });
    expect(editor.saveBlueprintInput).toHaveBeenCalledTimes(1);
  });

  it("leaves out a target that names nothing, so HA takes the default the tile shows (0.17.1)", async () => {
    const { service, editor } = setup();
    const places = placesRecipe({ extra: "target", more: "target" });
    for (const item of places.ingredients) item.field = FIELD_KIND.thing;
    jest.spyOn(service, "recipeOf").mockResolvedValue(places);

    await service.changeValues({
      entityId: "automation.x",
      values: { extra: { entity_id: [] }, more: { label_id: "deko" } },
    });

    expect(editor.saveBlueprintInput).toHaveBeenCalledWith(
      expect.objectContaining({ input: { more: { label_id: "deko" } } }),
    );
  });

  it("creates a blueprint automation with icon, folder, area and labels; a lamp as sensor only warns", async () => {
    const { service, flows, entries } = setup();

    const created = await service.create({
      domain: "automation",
      path: PATH,
      name: "Terrace light",
      categoryPath: "Outside",
      icon: " mdi:lightbulb ",
      areaId: "terrace",
      labelIds: ["lights"],
      values: { motion: "light.terrace", light: LIGHT, wait: "" },
    });

    expect(flows.create).toHaveBeenCalledWith({
      dto: { kind: "automation", name: "Terrace light", categoryPath: "Outside" },
      copyOf: { use_blueprint: { path: PATH, input: { motion: "light.terrace", light: LIGHT } } },
    });
    expect(entries.update).toHaveBeenCalledWith({
      entityId: "automation.new",
      changes: { icon: "mdi:lightbulb", areaId: "terrace", labelIds: ["lights"] },
    });
    expect(created).toEqual({
      entityId: "automation.new",
      isPlaced: true,
      isLeftOn: false,
      warnings: [
        { key: "motion", problems: [{ code: "wrongKind", params: { value: "light.terrace" } }] },
      ],
    });
  });

  it("switches a new automation off in the same request when Gleich einschalten is off (R1-F1)", async () => {
    const { service, entries } = setup();
    const base = { path: PATH, name: "X", values: { motion: MOTION, light: LIGHT } };

    const off = await service.create({ ...base, domain: "automation", isOn: false });
    const on = await service.create({ ...base, domain: "automation", isOn: true });
    const unsaid = await service.create({ ...base, domain: "automation" });

    expect(entries.runAction).toHaveBeenCalledTimes(1);
    expect(entries.runAction).toHaveBeenCalledWith({
      entityId: "automation.new",
      action: "turnOff",
    });
    expect([off.isLeftOn, on.isLeftOn, unsaid.isLeftOn]).toEqual([false, false, false]);
  });

  it("says the automation stayed on when HA refuses to switch it off; it stays", async () => {
    const { service, entries } = setup();
    entries.runAction.mockRejectedValue(new Error("gone"));
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const created = await service.create({
      domain: "automation",
      path: PATH,
      name: "X",
      values: { motion: MOTION, light: LIGHT },
      isOn: false,
    });

    expect(created).toMatchObject({ entityId: "automation.new", isLeftOn: true });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("refuses missing required values and unknown inputs before anything is made", async () => {
    const { service, flows } = setup();
    const base = { domain: "automation" as const, path: PATH, name: "X" };

    const missing = await errorOf(service.create({ ...base, values: { motion: MOTION } }));
    const unknown = await errorOf(
      service.create({ ...base, values: { motion: MOTION, light: LIGHT, door: "x" } }),
    );

    expect(missing).toBeInstanceOf(UnprocessableEntityException);
    expect((missing as UnprocessableEntityException).getResponse()).toEqual({
      message: "BLUEPRINT_VALUES_MISSING",
      problems: [{ code: "missing", path: "light" }],
    });
    expect(unknown).toBeInstanceOf(BadRequestException);
    expect(flows.create).not.toHaveBeenCalled();
  });

  it("keeps the new flow when area or labels fail", async () => {
    const { service, entries } = setup();
    entries.update.mockRejectedValue(new Error("area gone"));
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const created = await service.create({
      domain: "automation",
      path: PATH,
      name: "X",
      areaId: "gone",
      values: { motion: MOTION, light: LIGHT },
    });

    expect(created).toMatchObject({ entityId: "automation.new", isPlaced: false, warnings: [] });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("says why HA refused a new flow when the blueprint needs a newer Home Assistant (Fund 27)", async () => {
    const { service, flows, repository } = setup();
    const refused = new Error("Request failed with status 500");
    flows.create.mockRejectedValue(refused);
    const version = jest.spyOn(repository, "haVersion");
    const dimmer = {
      domain: "automation" as const,
      path: "demo/dimmer_remote.yaml",
      name: "X",
      values: {},
    };

    // A blueprint without min_version: as before, HA is not even asked for its version
    const plain = await errorOf(
      service.create({ ...dimmer, path: PATH, values: { motion: MOTION, light: LIGHT } }),
    );
    expect(plain).toBe(refused);
    expect(version).not.toHaveBeenCalled();

    // The demo's HA is new enough for "Dimmer remote" (2026.4.0): the cause stays HA's
    expect(await repository.haVersion()).toBe(DEMO_HA_VERSION);
    expect(await errorOf(service.create(dimmer))).toBe(refused);

    version.mockResolvedValue("2026.1.0");
    const newer = await errorOf(service.create(dimmer));
    expect(newer).toBeInstanceOf(UnprocessableEntityException);
    expect((newer as UnprocessableEntityException).getResponse()).toEqual({
      message: "BLUEPRINT_NEEDS_NEWER_HA",
      params: { minVersion: "2026.4.0", haVersion: "2026.1.0" },
    });

    // HA's version unknown or not to be had: no guess, HA's cause stays
    version.mockResolvedValue("");
    expect(await errorOf(service.create(dimmer))).toBe(refused);
    version.mockRejectedValue(new Error("gone"));
    expect(await errorOf(service.create(dimmer))).toBe(refused);
  });

  it("changes the values of a blueprint flow (A4), checked like new ones", async () => {
    const { service, editor } = setup();

    const saved = await service.changeValues({
      entityId: "automation.terrace",
      values: { motion: MOTION, light: LIGHT, wait: 30 },
    });

    // No own blueprint: no version to name
    expect(saved).toEqual({ warnings: [], path: expect.any(String) as string, version: null });
    expect(editor.saveBlueprintInput).toHaveBeenCalledWith({
      entityId: "automation.terrace",
      input: { motion: MOTION, light: LIGHT, wait: 30 },
      user: undefined,
    });
    await expect(
      service.changeValues({ entityId: "automation.terrace", values: { motion: MOTION } }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it("refuses values changed in HA since the page loaded them, as flows do (Fund 65)", async () => {
    const { service, editor } = setup();
    const inHa = { motion: MOTION, light: LIGHT, wait: 30 };
    editor.getBlueprintUse.mockResolvedValue({ kind: "automation", path: PATH, input: inHa });
    const values = { ...inHa, wait: 45 };

    // Someone saved 30 in HA meanwhile: nothing is written, the page is told so
    const refused = await errorOf(
      service.changeValues({ entityId: "automation.terrace", values, base: { ...inHa, wait: 20 } }),
    );
    expect(refused).toBeInstanceOf(ConflictException);
    expect((refused as ConflictException).getResponse()).toEqual({
      message: "FLOW_CHANGED_IN_HA",
      params: { entityId: "automation.terrace" },
    });
    expect(editor.saveBlueprintInput).not.toHaveBeenCalled();

    // HA's values in another key order are the same values; without a base it overwrites
    const reordered = { wait: 30, light: LIGHT, motion: MOTION };
    await service.changeValues({ entityId: "automation.terrace", values, base: reordered });
    await service.changeValues({ entityId: "automation.terrace", values });
    expect(editor.saveBlueprintInput).toHaveBeenCalledTimes(2);
  });

  // Session 146, list point 1: the first save reached HA, only its answer was lost
  it("saves values again that HA already holds, though the page started from others", async () => {
    const { service, editor } = setup();
    const inHa = { motion: MOTION, light: LIGHT, wait: 45 };
    editor.getBlueprintUse.mockResolvedValue({ kind: "automation", path: PATH, input: inHa });
    const base = { ...inHa, wait: 20 };

    // A key HA does not store goes while checking: what is compared is what HA would hold
    const values = { wait: 45, light: LIGHT, motion: MOTION };
    await service.changeValues({ entityId: "automation.terrace", values, base });

    expect(editor.saveBlueprintInput).toHaveBeenCalledTimes(1);
  });

  it("values changed in HA win over values that do not pass the check", async () => {
    const { service, editor } = setup();
    const inHa = { motion: MOTION, light: LIGHT, wait: 30 };
    editor.getBlueprintUse.mockResolvedValue({ kind: "automation", path: PATH, input: inHa });

    const refused = await errorOf(
      service.changeValues({
        entityId: "automation.terrace",
        values: { motion: MOTION },
        base: { ...inHa, wait: 20 },
      }),
    );

    expect(refused).toBeInstanceOf(ConflictException);
    expect(editor.saveBlueprintInput).not.toHaveBeenCalled();
  });

  it.each([
    ["away", new HaUnreachableError("Home Assistant is not connected")],
    ["too slow", new HaTimeoutError("the home")],
  ])(
    "values changed in HA, and HA %s while checking: that is said, not a change",
    async (_, gone) => {
      const { service, editor } = setup();
      const inHa = { motion: MOTION, light: LIGHT, wait: 30 };
      editor.getBlueprintUse.mockResolvedValue({ kind: "automation", path: PATH, input: inHa });
      jest.spyOn(service, "checkValues").mockRejectedValue(gone);

      const failed = await errorOf(
        service.changeValues({
          entityId: "automation.terrace",
          values: { ...inHa, wait: 45 },
          base: { ...inHa, wait: 20 },
        }),
      );

      expect(failed).toBe(gone);
      expect(editor.saveBlueprintInput).not.toHaveBeenCalled();
    },
  );

  it("checks the descriptions of own steps in a place again; HA's own and the blueprint's stay (finding 11)", async () => {
    const { service, editor, flows } = setup();
    const long = "x".repeat(101);
    const base = { motion: MOTION, light: LIGHT };
    const fieldsOf = (error: unknown) =>
      ((error as BadRequestException).getResponse() as { fields: unknown }).fields;

    // New: one line of at most 100 characters, as in a flow
    const made = await errorOf(
      service.create({
        domain: "automation",
        path: PATH,
        name: "X",
        values: {
          ...base,
          also_do: [
            { delay: 1, alias: long },
            { delay: 2, alias: "a\nb" },
          ],
        },
      }),
    );
    expect(made).toBeInstanceOf(BadRequestException);
    expect(fieldsOf(made)).toEqual([
      { field: "values.also_do.0.alias", message: "MAX_LENGTH" },
      { field: "values.also_do.1.alias", message: "INVALID_VALUE" },
    ]);
    expect(flows.create).not.toHaveBeenCalled();

    // An alias in a value that is no place (an object) is no description
    await service.create({
      domain: "automation",
      path: PATH,
      name: "X",
      values: { ...base, light_data: { alias: long } },
    });
    expect(flows.create).toHaveBeenCalledTimes(1);

    // Changing: one HA already had stays, wherever it went; a changed one is checked
    editor.getBlueprintUse.mockResolvedValue({
      kind: "automation",
      path: PATH,
      input: { ...base, also_do: [{ delay: 1, alias: long }] },
    });
    await service.changeValues({
      entityId: "automation.terrace",
      values: { ...base, also_do: [{ delay: 3 }, { delay: 1, alias: long }] },
    });
    expect(editor.saveBlueprintInput).toHaveBeenCalledTimes(1);

    const changed = await errorOf(
      service.changeValues({
        entityId: "automation.terrace",
        values: { ...base, also_do: [{ delay: 1, alias: `${long}y` }] },
      }),
    );
    expect(fieldsOf(changed)).toEqual([{ field: "values.also_do.0.alias", message: "MAX_LENGTH" }]);
    expect(editor.saveBlueprintInput).toHaveBeenCalledTimes(1);
  });
});

describe("a choice of several with nothing ticked (0.18, Fund 176)", () => {
  it("is saved where the default ticks something, and left out elsewhere", async () => {
    const { service, editor } = setup();
    const read = placesRecipe({ days: "select", free: "select" });
    for (const item of read.ingredients) {
      item.field = FIELD_KIND.select;
      item.selector.options = { multiple: true, options: ["mon", "tue"] };
    }
    read.ingredients[0].default = ["mon"];
    jest.spyOn(service, "recipeOf").mockResolvedValue(read);

    const values = { days: [], free: [] };
    const { warnings } = await service.changeValues({ entityId: "automation.x", values });
    expect(editor.saveBlueprintInput).toHaveBeenCalledWith(
      expect.objectContaining({ input: { days: [] } }),
    );
    expect(warnings).toEqual([]);
  });
});

describe("a value of an ingredient the blueprint no longer has (0.18, Fund 179)", () => {
  const OLD = { old_mode: { level: 3, steps: ["a"] } };
  const VALUES = { motion: MOTION, light: LIGHT, wait: 30 };

  function setupWithOld() {
    const all = setup();
    const input = { ...VALUES, ...OLD };
    all.editor.getBlueprintUse.mockResolvedValue({ kind: "automation", path: PATH, input });
    return all;
  }
  const save = (service: BlueprintFlowsService, values: Record<string, unknown>) =>
    service.changeValues({ entityId: "automation.terrace", values });

  it("does not block saving others and stays, whatever the order of its keys", async () => {
    const { service, editor } = setupWithOld();
    const old_mode = { steps: ["a"], level: 3 };
    await save(service, { ...VALUES, wait: 45, old_mode });
    expect(editor.saveBlueprintInput).toHaveBeenCalledWith(
      expect.objectContaining({ input: { ...VALUES, wait: 45, ...OLD } }),
    );
  });

  it("goes once it is left out", async () => {
    const { service, editor } = setupWithOld();
    await save(service, VALUES);
    expect(editor.saveBlueprintInput).toHaveBeenCalledWith(
      expect.objectContaining({ input: VALUES }),
    );
  });

  it("is refused when it changed, and so is one that was not there", async () => {
    const { service, editor } = setupWithOld();
    const refused = [
      await errorOf(save(service, { ...VALUES, old_mode: { level: 4, steps: ["a"] } })),
      await errorOf(save(service, { ...VALUES, ...OLD, other: 1 })),
      await errorOf(service.checkValues({ domain: "automation", path: PATH, values: OLD })),
    ];
    for (const error of refused) expect(error).toBeInstanceOf(BadRequestException);
    expect(editor.saveBlueprintInput).not.toHaveBeenCalled();
  });
});

describe("demo HA and blueprint flows", () => {
  it("refuses a missing value like HA and hands the flow out filled in, own keys on top", async () => {
    const { rest, ha } = setup();
    const path = HA_REST_PATH.automationConfig + "bp7";

    await expect(
      rest.post({
        path,
        body: { id: "bp7", alias: "BP", use_blueprint: { path: PATH, input: {} } },
      }),
    ).rejects.toThrow("Missing input motion, light");

    await rest.post({
      path,
      body: {
        id: "bp7",
        alias: "BP",
        mode: "single",
        use_blueprint: { path: PATH, input: { motion: MOTION, light: LIGHT } },
      },
    });
    const registry = await ha.call<HaEntityRegistryEntry[]>({
      type: HA_COMMAND.entityRegistryList,
    });
    const entityId = registry.find((item) => item.unique_id === "bp7")?.entity_id;
    const { config } = await ha.call<{ config: Record<string, unknown> }>({
      type: HA_COMMAND.automationConfig,
      payload: { entity_id: entityId },
    });

    expect(config).toMatchObject({ id: "bp7", alias: "BP", mode: "single" });
    expect(config.use_blueprint).toBeUndefined();
    expect(config.triggers).toEqual([
      { trigger: "state", entity_id: MOTION, from: "off", to: "on" },
    ]);
  });
});
