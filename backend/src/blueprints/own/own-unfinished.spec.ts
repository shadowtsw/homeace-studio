import { BadRequestException, Logger, UnprocessableEntityException } from "@nestjs/common";

import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { createDemoHome } from "../../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../../demo/demo-ha.services";
import { FakeHa } from "../../demo/fake-ha";
import { EditorService } from "../../editor/editor.service";
import { FlowWriteGate } from "../../editor/flow-write-gate";
import type { FlowsService } from "../../editor/flows.service";
import { HaEditorRepository } from "../../editor/repositories/ha-editor.repository";
import type { EntriesService } from "../../entries/entries.service";
import { HA_COMMAND, HA_REST_PATH } from "../../ha/ha.constants";
import { HaCommandError } from "../../ha/ha-command.error";
import { HaTimeoutError } from "../../ha/ha-timeout.error";
import type { HaState } from "../../ha/ha.types";
import { HomeFactsService } from "../../lookups/home-facts.service";
import type { HomeSnapshotService } from "../../snapshot/home-snapshot.service";
import type { VersionsService } from "../../versions/versions.service";
import { BlueprintFlowsService } from "../blueprint-flows.service";
import { BlueprintsService } from "../blueprints.service";
import { runCheck } from "../check/blueprint-check";
import { FlowCheckService } from "../flow-check.service";
import { BlueprintCheckerService } from "../check/blueprint-checker.service";
import { HaBlueprintRepository } from "../repositories/ha-blueprint.repository";
import { MemoryOwnHistoryRepository } from "../repositories/memory-own-history.repository";
import type { StandStill } from "../stand-still";
import type { BlueprintStandStillService } from "../stand-still.service";
import { withTriggerBridges } from "../../core/blueprints/recipe/triggerBridges";
import { frozenRecipe } from "./frozen-copy";
import { addOwnVersion, withCopy } from "./own-history";
import { OwnBlueprintsService } from "./own-blueprints.service";
import { OwnLocksService } from "./own-locks.service";
import { OwnCopiesService } from "./own-copies.service";

const DOMAIN = "automation" as const;
const MAIN = "homeace/hall_light.yaml";
const TEMPLATE = { condition: "template" };
const VALUES = { motion: "binary_sensor.terrace_motion", light: { entity_id: "light.terrace" } };
const NEXT = { domain: DOMAIN, path: MAIN, allowDrop: [], language: "en" as const };
/** HA's answer for a flow it would not load, and for one it would. */
const REFUSED = { conditions: { valid: false, error: "required key not provided at '[0].x'" } };
const TAKEN = { conditions: { valid: true, error: null } };

/** The demo's HA with the service of own blueprints on it. */
function setup() {
  const fake = new FakeHa(createDemoHome());
  const ha = new DemoHaConnectionService(fake);
  const rest = new DemoHaRestService(fake);
  const checker = new BlueprintCheckerService(({ request }) =>
    Promise.resolve(runCheck(JSON.parse(JSON.stringify(request)) as typeof request)),
  );
  const repository = new HaBlueprintRepository(ha);
  const blueprints = new BlueprintsService(repository, checker);
  const versions = {
    recordSaved: jest.fn(),
    keepCurrent: jest.fn(),
    closeOpen: jest.fn(),
    writeAsOwn: jest.fn(({ write }: { write: () => Promise<void> }) => write()),
  };
  const editor = new EditorService(
    new HaEditorRepository(ha, rest),
    versions as unknown as VersionsService,
  );
  const histories = new MemoryOwnHistoryRepository();
  const gate = new FlowWriteGate();
  const locks = new OwnLocksService(histories, editor, gate);
  locks.onModuleInit();
  const flows = new BlueprintFlowsService(
    blueprints,
    new HomeFactsService(ha),
    {} as FlowsService,
    editor,
    {} as EntriesService,
    new FlowCheckService(repository),
    locks,
  );
  /** Flows standing still (the check-up's list); none unless a test says so. */
  const standing: StandStill[] = [];
  const own = new OwnBlueprintsService(
    blueprints,
    checker,
    flows,
    editor,
    histories,
    { invalidate: jest.fn() } as unknown as HomeSnapshotService,
    {
      find: () => Promise.resolve(standing),
      uncounted: () => Promise.resolve(standing),
    } as unknown as BlueprintStandStillService,
    new FlowCheckService(repository),
    new OwnCopiesService(blueprints, checker, histories),
    locks,
  );
  const save = jest.spyOn(blueprints, "save");

  /** The demo's motion light as "Hall light", with more steps at the end of its lists. */
  async function recipe(more: Record<string, object[]> = {}): Promise<Recipe> {
    const view = await blueprints.read({ domain: DOMAIN, path: "demo/light_on_motion.yaml" });
    if (!view.checked.isOk) throw new Error("demo blueprint refused");
    const flow = { ...view.checked.recipe.flow };
    for (const [list, steps] of Object.entries(more)) {
      flow[list] = [...((flow[list] as object[] | undefined) ?? []), ...steps];
    }
    return { ...view.checked.recipe, name: "Hall light", flow };
  }
  const unfinished = () => recipe({ conditions: [TEMPLATE] });

  /** An automation on a blueprint file, saved the way HA's own dialog does. */
  async function automationOn(path: string, id: string): Promise<string> {
    const use = { path, input: VALUES };
    const body = { id, alias: `Hall ${id}`, use_blueprint: use };
    await rest.post({ path: HA_REST_PATH.automationConfig + id, body });
    return `automation.hall_${id}`;
  }
  /** The next version with an empty template, the way HomeAce up to 0.17.1 saved one. */
  async function saveUnfinished(): Promise<void> {
    const ref = { domain: DOMAIN, path: MAIN };
    const next = await unfinished();
    const check = await checker.check({ recipe: next });
    if (!check.isOk) throw new Error("refused");
    await repository.save({ ...ref, yaml: check.yaml, allowOverride: true });
    const { hash } = await blueprints.readFile(ref);
    await histories.update({
      ...ref,
      change: (stored) => ({
        ...addOwnVersion({ history: stored, recipe: next, note: "", at: "2026-12-19T20:00:00Z" }),
        fileHash: hash ?? "",
      }),
    });
  }
  const files = async () =>
    (await blueprints.list())
      .map((row) => row.path)
      .filter((path) => path.startsWith("homeace/hall_light"));
  const pathOf = async (entityId: string) => (await editor.getBlueprintUse(entityId)).path;
  const stateOf = async (entityId: string) => {
    const states = await ha.call<HaState[]>({ type: HA_COMMAND.getStates });
    return states.find((state) => state.entity_id === entityId)?.state;
  };

  return {
    own,
    editor,
    checker,
    repository,
    flows,
    blueprints,
    histories,
    standing,
    saveUnfinished,
    files,
    save,
    recipe,
    unfinished,
    automationOn,
    pathOf,
    stateOf,
  };
}

const refusal = (step: string) => ({
  status: 422,
  response: { message: "BLUEPRINT_UNFINISHED", params: { step } },
});

beforeEach(() => {
  jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
  // Jest's realm: structuredClone makes objects the gate refuses (own-blueprints.service.spec.ts)
  jest
    .spyOn(globalThis, "structuredClone")
    .mockImplementation(<T>(value: T): T =>
      value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T),
    );
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("a version with a step that is not filled in (0.17.2, Fund 73)", () => {
  it("is never saved as a new own blueprint, and HA gets no file", async () => {
    const { own, save, unfinished } = setup();
    await expect(own.create({ recipe: await unfinished() })).rejects.toMatchObject(
      refusal("template"),
    );
    expect(save).not.toHaveBeenCalled();
  });

  it("is never saved as the next version, also deep in a branch", async () => {
    const { own, save, recipe } = setup();
    await own.create({ recipe: await recipe() });
    save.mockClear();
    const next = await recipe({
      // oxlint-disable-next-line unicorn/no-thenable
      actions: [{ if: [], then: [{ wait_for_trigger: [{ trigger: "state" }] }] }],
    });
    const options = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [],
      allowDrop: [],
      language: "en" as const,
    };

    await expect(own.update({ ...options, recipe: next })).rejects.toMatchObject(refusal("state"));
    expect(save).not.toHaveBeenCalled();
    expect((await own.versions({ domain: DOMAIN, path: MAIN })).versions).toHaveLength(1);
  });

  it("asks HA's catalog for the kinds HA describes itself, and goes on without it", async () => {
    const { own, editor, recipe } = setup();
    const next = await recipe({ triggers: [{ trigger: "door.opened" }] });
    const catalog = jest.spyOn(editor, "getCatalog");
    catalog.mockResolvedValueOnce({
      triggers: { "door.opened": { name: "", description: null, fields: {}, target: {} } },
      conditions: {},
      actions: {},
      states: {},
      attributes: {},
    });
    await expect(own.create({ recipe: next })).rejects.toMatchObject(refusal("door.opened"));

    catalog.mockRejectedValueOnce(new Error("no catalog"));
    await expect(own.create({ recipe: next })).resolves.toMatchObject({ path: MAIN });
  });
});

describe("before the next version is written, Home Assistant is asked (0.17.2, Fund 74)", () => {
  /** An own blueprint with two automations on it. */
  async function running() {
    const home = setup();
    await home.own.create({ recipe: await home.recipe() });
    const one = await home.automationOn(MAIN, "one");
    const two = await home.automationOn(MAIN, "two");
    home.save.mockClear();
    const next = await home.recipe({ actions: [{ action: "light.turn_on" }] });
    return { ...home, one, two, next };
  }

  it("saves nothing when HA would not load one that goes along, and names it with HA's reason", async () => {
    const { own, repository, save, one, next, stateOf, pathOf } = await running();
    // Only with the new version: the flow so far has no "light.turn_on" at its end
    jest
      .spyOn(repository, "validate")
      .mockImplementation(({ actions }) =>
        Promise.resolve((actions as object[]).length > 5 ? REFUSED : TAKEN),
      );

    await expect(own.update({ ...NEXT, recipe: next, stayOn: [] })).rejects.toMatchObject({
      status: 409,
      response: {
        message: "BLUEPRINT_GOES_ALONG_REFUSED",
        params: { entityId: one, reason: "conditions: required key not provided at '[0].x'" },
      },
    });
    expect(save).not.toHaveBeenCalled();
    expect([await stateOf(one), await pathOf(one)]).toEqual(["on", MAIN]);
  });

  it("asks with the values of each automation and its own keys on top", async () => {
    const { own, repository, editor, next } = await running();
    const validate = jest.spyOn(repository, "validate");
    const use = editor.getBlueprintUse.bind(editor);
    jest.spyOn(editor, "getBlueprintUse").mockImplementation(async (entityId) => {
      const found = await use(entityId);
      return { ...found, stored: { ...found.stored, conditions: [{ condition: "sun" }] } };
    });
    await own.update({ ...NEXT, recipe: next, stayOn: [] }).catch(() => undefined);

    const [sent] = validate.mock.calls[0] ?? [];
    expect(sent?.conditions).toEqual([{ condition: "sun" }]);
    expect(JSON.stringify(sent?.triggers)).toContain(VALUES.motion);
    expect(JSON.stringify(sent)).not.toContain("!input");
  });

  it("saves nothing while HA does not answer, and says so", async () => {
    const { own, repository, save, next } = await running();
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    jest.spyOn(repository, "validate").mockRejectedValue(new HaTimeoutError("x"));

    await expect(own.update({ ...NEXT, recipe: next, stayOn: [] })).rejects.toMatchObject({
      status: 503,
      response: { message: "BLUEPRINT_NOT_CHECKED" },
    });
    expect(save).not.toHaveBeenCalled();
  });

  it("takes a check that HA itself fell over as refused: loading falls over it too", async () => {
    const { own, repository, next } = await running();
    const crash = new HaCommandError("unknown_error", "Unknown error");
    jest
      .spyOn(repository, "validate")
      .mockImplementation(({ actions }) =>
        (actions as object[]).length > 5 ? Promise.reject(crash) : Promise.resolve(TAKEN),
      );
    await expect(own.update({ ...NEXT, recipe: next, stayOn: [] })).rejects.toMatchObject({
      response: { message: "BLUEPRINT_GOES_ALONG_REFUSED" },
    });
  });

  it("never asks HA about a flow so big that it would drop the connection", async () => {
    const { flows, repository, recipe } = setup();
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const validate = jest.spyOn(repository, "validate");
    const checks = new FlowCheckService(repository);
    const big = { ...(await recipe()), flow: { triggers: [], actions: ["x".repeat(2_100_000)] } };

    await expect(
      checks.refusalOf({ domain: DOMAIN, recipe: big, values: VALUES }),
    ).rejects.toMatchObject({ status: 503 });
    expect(validate).not.toHaveBeenCalled();
    expect(flows).toBeDefined();
  });

  it("lets a forum blueprint through that HA takes, whatever its kinds are", async () => {
    const { own, recipe, one, stateOf } = await running();
    const next = await recipe({ triggers: [{ trigger: "my_integration.happened" }] });
    await own.update({ ...NEXT, recipe: next, stayOn: [] });
    expect(await stateOf(one)).toBe("on");
  });
});

describe("mode and max of the next version are checked like the steps (0.17.3, Fund 79)", () => {
  it("one would stand still with max 1: it stays, the row says why, nothing else changes", async () => {
    const home = setup();
    const { own, recipe, stateOf, pathOf } = home;
    await own.create({ recipe: await recipe() });
    const one = await home.automationOn(MAIN, "one");
    // HA saves this file and `validate_config` takes it; setting the flow up fails (max < 2)
    const next = {
      ...(await recipe()),
      flow: { ...(await recipe()).flow, mode: "queued", max: 1 },
    };
    const ref = { domain: DOMAIN, path: MAIN };

    const plan = await own.plan({ ...ref, recipe: next, checkFlows: true });
    expect(plan.rows).toEqual([
      {
        entityId: one,
        missing: [],
        unused: [],
        refusal: "Hall light: max: value must be at least 2",
        why: { kind: "runSetting", setting: "max", value: "1", name: "Hall light" },
        stuck: null,
      },
    ]);
    await expect(own.update({ ...NEXT, recipe: next, stayOn: [] })).rejects.toMatchObject({
      status: 409,
      response: { message: "BLUEPRINT_GOES_ALONG_REFUSED", params: { entityId: one } },
    });

    await own.update({ ...NEXT, recipe: next, stayOn: [one] });
    expect([await stateOf(one), await pathOf(one)]).toEqual(["on", "homeace/hall_light_v1.yaml"]);
  });
});

describe("a version saved unfinished before blocks nothing any more (0.17.2, Fund 74)", () => {
  const COPY = "homeace/hall_light_v2.yaml";
  const ref = { domain: DOMAIN, path: MAIN };

  /** Version 2 is unfinished, both automations on it stand still. */
  async function stuck() {
    const home = setup();
    await home.own.create({ recipe: await home.recipe() });
    const one = await home.automationOn(MAIN, "one");
    const two = await home.automationOn(MAIN, "two");
    await home.saveUnfinished();
    return { ...home, one, two };
  }

  it("its automations stand still, go along with the repaired version and run again", async () => {
    const { own, one, two, recipe, stateOf, files } = await stuck();
    expect([await stateOf(one), await stateOf(two)]).toEqual(["unavailable", "unavailable"]);

    const next = await recipe();
    const plan = await own.plan({ ...ref, recipe: next, checkFlows: true });
    const reason = "conditions: required key not provided at '[0].value_template'";
    expect(plan.rows).toEqual(
      [one, two].map((entityId) => ({
        entityId,
        missing: [],
        unused: [],
        refusal: null,
        stuck: reason,
      })),
    );

    await own.update({ ...NEXT, recipe: next, stayOn: [] });
    expect([await stateOf(one), await stateOf(two)]).toEqual(["on", "on"]);
    expect(await files()).toEqual([MAIN]);
  });

  it("the plan asked while typing does not ask HA about every automation", async () => {
    const { own, repository, recipe, one, two } = await stuck();
    const validate = jest.spyOn(repository, "validate");
    const { rows } = await own.plan({ ...ref, recipe: await recipe() });
    expect(rows).toEqual([one, two].map((entityId) => ({ entityId, missing: [], unused: [] })));
    expect(validate).not.toHaveBeenCalled();
  });

  it("one that stands still cannot stay; it is said before a copy is written", async () => {
    const { own, one, recipe, files } = await stuck();
    const saving = own.update({ ...NEXT, recipe: await recipe(), stayOn: [one] });
    await expect(saving).rejects.toMatchObject({
      status: 409,
      response: { message: "BLUEPRINT_CANNOT_STAY", params: { entityId: one } },
    });
    expect(await files()).toEqual([MAIN]);
  });

  it("one that lacks a required value of the new version does not hold the save up", async () => {
    const { own, one, recipe, stateOf } = await stuck();
    const base = await recipe();
    const ingredients = base.ingredients.map((item) =>
      item.key === "wait" ? { ...item, role: "required" as const, default: undefined } : item,
    );
    const next = { ...base, ingredients };
    const { rows } = await own.plan({ ...ref, recipe: next, checkFlows: true });
    expect(rows[0]).toMatchObject({ entityId: one, missing: ["wait"], refusal: null });

    await own.update({ ...NEXT, recipe: next, stayOn: [] });
    // It stood still before and does so until it gets the value; nothing became worse
    expect(await stateOf(one)).toBe("unavailable");
    expect((await own.versions(ref)).versions).toHaveLength(3);
  });

  it("says which step is missing when an automation is to be made or changed on it", async () => {
    const { own, flows, one, unfinished } = await stuck();
    const said = {
      status: 422,
      response: {
        message: "BLUEPRINT_VERSION_UNFINISHED",
        params: { name: "Hall light", step: "template" },
      },
    };
    await expect(flows.changeValues({ entityId: one, values: VALUES })).rejects.toMatchObject(said);
    expect((await unfinished()).name).toBe("Hall light");
    // Version 1 on a copy, the unfinished one is the newest: "Auf Version 2 umstellen"
    expect((await own.versions(ref)).versions.map((item) => item.number)).toEqual([1, 2]);
  });

  it("an unused copy of it can be deleted, one that a flow stands still on cannot", async () => {
    const { own, histories, repository, checker, unfinished, standing, files } = await stuck();
    const check = await checker.check({ recipe: await unfinished() });
    if (!check.isOk) throw new Error("refused");
    await repository.save({ domain: DOMAIN, path: COPY, yaml: check.yaml, allowOverride: false });
    await histories.update({
      ...ref,
      change: (stored) => withCopy({ history: stored, number: 2, copyPath: COPY }),
    });

    // HA 2025.8 does not count a flow it could not load as a user
    const still = { entityId: "automation.x", domain: DOMAIN, path: COPY, blueprintName: "H" };
    standing.push({ ...still, reason: "unfinished" });
    await expect(own.delete({ domain: DOMAIN, path: COPY })).rejects.toMatchObject({
      response: { message: "BLUEPRINT_IN_USE" },
    });
    standing.length = 0;
    await own.delete({ domain: DOMAIN, path: COPY });
    expect(await files()).toEqual([MAIN]);
  });

  it("counts those standing still as users where HA does not (2025.8)", async () => {
    const { own, blueprints, one, two, standing, recipe, stateOf } = await stuck();
    jest.spyOn(blueprints, "users").mockResolvedValue([]);
    for (const entityId of [one, two]) {
      const still = { entityId, domain: DOMAIN, path: MAIN, blueprintName: "Hall light" };
      standing.push({ ...still, reason: "unfinished" });
    }
    const { rows } = await own.plan({ ...ref, recipe: await recipe(), checkFlows: true });
    expect(rows.map((row) => row.entityId)).toEqual([one, two]);
    await expect(own.delete(ref)).rejects.toMatchObject({
      response: { message: "BLUEPRINT_IN_USE", params: { count: 2 } },
    });
    await own.update({ ...NEXT, recipe: await recipe(), stayOn: [] });
    expect(await stateOf(one)).toBe("on");
  });
});

describe("switching those that stay: all or none (0.17.2, Fund 74)", () => {
  const COPY = "homeace/hall_light_v1.yaml";
  const ref = { domain: DOMAIN, path: MAIN };
  const refused = new BadRequestException({ message: "FLOW_INVALID", params: { reason: "no" } });

  /** Two automations stay on version 1; the second step of switching the second one fails. */
  async function switching(error: unknown) {
    const home = setup();
    await home.own.create({ recipe: await home.recipe() });
    const one = await home.automationOn(MAIN, "one");
    const two = await home.automationOn(MAIN, "two");
    const next = await home.recipe({ actions: [{ action: "light.turn_on" }] });
    const move = home.editor.moveToBlueprint.bind(home.editor);
    const moving = jest.spyOn(home.editor, "moveToBlueprint");
    moving.mockImplementation(async (options) => {
      if (options.entityId === two && options.path === COPY) throw error;
      await move(options);
    });
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const update = () => home.own.update({ ...NEXT, recipe: next, stayOn: [one, two] });
    return { ...home, one, two, update, moving };
  }

  it("one HA refuses takes the others back and leaves no copy", async () => {
    const { own, one, two, update, moving, pathOf, stateOf, files, save } =
      await switching(refused);
    save.mockClear();
    await expect(update()).rejects.toMatchObject({
      status: 409,
      response: { message: "BLUEPRINT_SWITCH_REFUSED", params: { entityId: two, reason: "no" } },
    });

    expect([await pathOf(one), await pathOf(two)]).toEqual([MAIN, MAIN]);
    expect([await stateOf(one), await stateOf(two)]).toEqual(["on", "on"]);
    expect(await files()).toEqual([MAIN]);
    expect(save).toHaveBeenCalledTimes(1);
    const { versions } = await own.versions(ref);
    expect(versions.map(({ number, path }) => [number, path])).toEqual([[1, MAIN]]);
    // The next try is a first one
    moving.mockRestore();
    await update();
    expect([await pathOf(one), await pathOf(two)]).toEqual([COPY, COPY]);
  });

  it("HA gone in between: the error stays what it is", async () => {
    const gone = new HaTimeoutError("config");
    const { one, update, pathOf, files } = await switching(gone);
    await expect(update()).rejects.toBe(gone);
    expect(await pathOf(one)).toBe(MAIN);
    expect(await files()).toEqual([MAIN]);
  });

  it("a main file HA refuses takes everyone back; no answer takes nobody back", async () => {
    const { blueprints, repository, one, two, update, moving, pathOf, files } =
      await switching(refused);
    moving.mockRestore();
    let answer: Error = new UnprocessableEntityException({ message: "BLUEPRINT_INVALID" });
    const saving = jest
      .spyOn(blueprints, "save")
      .mockImplementation((options) =>
        options.path === MAIN
          ? Promise.reject(answer)
          : repository.save({ ...options, allowOverride: false }).then(() => undefined),
      );

    await expect(update()).rejects.toBe(answer);
    expect([await pathOf(one), await pathOf(two)]).toEqual([MAIN, MAIN]);
    expect(await files()).toEqual([MAIN]);

    answer = new HaTimeoutError("blueprint/save");
    await expect(update()).rejects.toBe(answer);
    expect([await pathOf(one), await pathOf(two)]).toEqual([COPY, COPY]);
    saving.mockRestore();
  });
});

describe("a trigger's formula that reads a name HA does not know there (0.17.3, Fund 86)", () => {
  const reads = (name: string) => ({
    trigger: "template",
    value_template: `{{ states('input_number.living_room_target') | float(0) > ${name} }}`,
  });
  const unknown = {
    status: 422,
    response: {
      message: "BLUEPRINT_TRIGGER_NAME_UNKNOWN",
      params: { name: "nobody_knows", step: "template" },
    },
  };

  it("the plan names it, and the next version is not saved", async () => {
    const { own, save, recipe } = setup();
    await own.create({ recipe: await recipe() });
    save.mockClear();
    const next = await recipe({ triggers: [reads("nobody_knows")] });

    const plan = await own.plan({ domain: DOMAIN, path: MAIN, recipe: next });
    expect(plan.unknownName).toEqual({
      name: "nobody_knows",
      path: "triggers.1",
      kind: "template",
    });
    await expect(own.update({ ...NEXT, recipe: next, stayOn: [] })).rejects.toMatchObject(unknown);
    expect(save).not.toHaveBeenCalled();
    await expect(own.create({ recipe: next })).rejects.toMatchObject(unknown);
  });

  it("an ingredient's variable or a trigger variable is known; HA's silence blocks nothing", async () => {
    const { own, repository, recipe } = setup();
    await own.create({ recipe: await recipe() });
    const base = await recipe({ triggers: [reads("limit")] });
    const known = {
      ...base,
      flow: { ...base.flow, trigger_variables: { limit: 50 } },
    };
    expect((await own.plan({ domain: DOMAIN, path: MAIN, recipe: known })).unknownName).toBeNull();

    const next = await recipe({ triggers: [reads("nobody_knows")] });
    jest.spyOn(repository, "unknownNames").mockRejectedValue(new HaTimeoutError("render_template"));
    expect((await own.plan({ domain: DOMAIN, path: MAIN, recipe: next })).unknownName).toBeNull();
  });
});

describe("a trigger's formula reads an ingredient bridged only in variables (0.17.3, Fund 92)", () => {
  const LIMIT = {
    key: "limit",
    name: "Limit",
    description: "",
    selector: { kind: "number" as const, options: { min: 0, max: 100 } },
    field: "number" as const,
    role: "optional" as const,
    default: 50,
    section: null,
    bridges: [{ variable: "limit" }],
  };
  const reads = {
    trigger: "template",
    value_template: "{{ states('input_number.living_room_target') | float(0) > limit }}",
  };
  /** The recipe as a client sends it that skips the browser's `forSaving`. */
  async function handTyped(recipe: () => Promise<Recipe>): Promise<Recipe> {
    const base = await recipe();
    const flow = { ...base.flow, triggers: [...(base.flow.triggers as object[]), reads] };
    return { ...base, ingredients: [...base.ingredients, LIMIT], flow };
  }
  const bridgesIn = async (blueprints: BlueprintsService, path: string) => {
    const view = await blueprints.read({ domain: DOMAIN, path });
    if (!view.checked.isOk) throw new Error("refused");
    return view.checked.recipe.ingredients.find((item) => item.key === "limit")?.bridges;
  };

  it("is saved where HA finds it: in trigger_variables, once, as the browser saves it", async () => {
    const { own, blueprints, recipe } = setup();
    const created = await own.create({ recipe: await handTyped(recipe) });
    expect(await bridgesIn(blueprints, created.path)).toEqual([
      { variable: "limit", isTriggerVariable: true },
    ]);

    await own.update({ ...NEXT, path: created.path, recipe: await handTyped(recipe), stayOn: [] });
    expect(await bridgesIn(blueprints, created.path)).toEqual([
      { variable: "limit", isTriggerVariable: true },
    ]);
  });

  it("the plan judges what is saved; one bridged already stays exactly so", async () => {
    const { own, recipe } = setup();
    const created = await own.create({ recipe: await recipe() });
    const sent = await handTyped(recipe);
    const plan = await own.plan({ domain: DOMAIN, path: created.path, recipe: sent });
    expect(plan.unknownName).toBeNull();
    // Twice changes nothing: the browser's `forSaving` has moved it already
    const moved = { ...LIMIT, bridges: [{ variable: "limit", isTriggerVariable: true }] };
    const browser = { ...sent, ingredients: [...sent.ingredients.slice(0, -1), moved] };
    expect(withTriggerBridges(browser)).toBe(browser);
  });
});

describe("a copy HA wrote after it gave no answer (0.17.3, Fund 85)", () => {
  const COPY = "homeace/hall_light_v1.yaml";
  const ref = { domain: DOMAIN, path: MAIN };

  /** Version 1 with an automation on it, and the copy of version 1 HA wrote after a timeout. */
  async function leftOver(copy: (recipe: Recipe) => Recipe = (recipe) => recipe) {
    const home = setup();
    const first = await home.recipe();
    await home.own.create({ recipe: first });
    const one = await home.automationOn(MAIN, "one");
    const frozen = frozenRecipe({ recipe: copy(first), number: 1, language: "en" });
    const check = await home.checker.check({ recipe: frozen });
    if (!check.isOk) throw new Error("refused");
    await home.repository.save({
      domain: DOMAIN,
      path: COPY,
      yaml: check.yaml,
      allowOverride: false,
    });
    const next = await home.recipe({ actions: [{ action: "light.turn_on" }] });
    await home.own.update({ ...NEXT, recipe: next, stayOn: [one] });
    return { ...home, one };
  }

  it("is taken as the copy of its version the next time, not a second one beside it", async () => {
    const { own, one, files, pathOf } = await leftOver();
    expect(await files()).toEqual([MAIN, COPY]);
    expect(await pathOf(one)).toBe(COPY);
    const { versions } = await own.versions(ref);
    expect(versions.map(({ number, path }) => [number, path])).toEqual([
      [1, COPY],
      [2, MAIN],
    ]);
  });

  it("a file of that name with something else in it stays as it is", async () => {
    const other = (recipe: Recipe): Recipe => ({ ...recipe, description: "someone else's" });
    const { one, files, pathOf } = await leftOver(other);
    expect((await files()).sort()).toEqual([MAIN, COPY, "homeace/hall_light_v1_2.yaml"]);
    expect(await pathOf(one)).toBe("homeace/hall_light_v1_2.yaml");
  });
});
