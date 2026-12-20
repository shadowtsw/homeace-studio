import { Logger } from "@nestjs/common";

import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { createDemoHome } from "../../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../../demo/demo-ha.services";
import { FakeHa } from "../../demo/fake-ha";
import { EditorService } from "../../editor/editor.service";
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
import { MemoryOwnHistoryRepository } from "../repositories/own-history.repository";
import type { BlueprintStandStillService } from "../stand-still.service";
import { OwnBlueprintsService } from "./own-blueprints.service";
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
  const versions = { recordSaved: jest.fn(), closeOpen: jest.fn() };
  const editor = new EditorService(
    new HaEditorRepository(ha, rest),
    versions as unknown as VersionsService,
  );
  const flows = new BlueprintFlowsService(
    blueprints,
    new HomeFactsService(ha),
    {} as FlowsService,
    editor,
    {} as EntriesService,
    new FlowCheckService(repository),
  );
  const histories = new MemoryOwnHistoryRepository();
  const own = new OwnBlueprintsService(
    blueprints,
    checker,
    flows,
    editor,
    histories,
    { invalidate: jest.fn() } as unknown as HomeSnapshotService,
    { find: () => Promise.resolve([]) } as unknown as BlueprintStandStillService,
    new FlowCheckService(repository),
    new OwnCopiesService(blueprints, checker, histories),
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
  const pathOf = async (entityId: string) => (await editor.getBlueprintUse(entityId)).path;
  const stateOf = async (entityId: string) => {
    const states = await ha.call<HaState[]>({ type: HA_COMMAND.getStates });
    return states.find((state) => state.entity_id === entityId)?.state;
  };

  return {
    own,
    editor,
    repository,
    flows,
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
