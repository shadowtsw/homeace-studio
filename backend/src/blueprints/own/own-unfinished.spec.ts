import { Logger } from "@nestjs/common";

import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { createDemoHome } from "../../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../../demo/demo-ha.services";
import { FakeHa } from "../../demo/fake-ha";
import { EditorService } from "../../editor/editor.service";
import type { FlowsService } from "../../editor/flows.service";
import { HaEditorRepository } from "../../editor/repositories/ha-editor.repository";
import type { EntriesService } from "../../entries/entries.service";
import { HomeFactsService } from "../../lookups/home-facts.service";
import type { HomeSnapshotService } from "../../snapshot/home-snapshot.service";
import type { VersionsService } from "../../versions/versions.service";
import { BlueprintFlowsService } from "../blueprint-flows.service";
import { BlueprintsService } from "../blueprints.service";
import { runCheck } from "../check/blueprint-check";
import { BlueprintCheckerService } from "../check/blueprint-checker.service";
import { HaBlueprintRepository } from "../repositories/ha-blueprint.repository";
import { MemoryOwnHistoryRepository } from "../repositories/own-history.repository";
import type { BlueprintStandStillService } from "../stand-still.service";
import { OwnBlueprintsService } from "./own-blueprints.service";

const DOMAIN = "automation" as const;
const MAIN = "homeace/hall_light.yaml";
const TEMPLATE = { condition: "template" };

/** The demo's HA with the service of own blueprints on it. */
function setup() {
  const fake = new FakeHa(createDemoHome());
  const ha = new DemoHaConnectionService(fake);
  const checker = new BlueprintCheckerService(({ request }) =>
    Promise.resolve(runCheck(JSON.parse(JSON.stringify(request)) as typeof request)),
  );
  const repository = new HaBlueprintRepository(ha);
  const blueprints = new BlueprintsService(repository, checker);
  const versions = { recordSaved: jest.fn(), closeOpen: jest.fn() };
  const editor = new EditorService(
    new HaEditorRepository(ha, new DemoHaRestService(fake)),
    versions as unknown as VersionsService,
  );
  const flows = new BlueprintFlowsService(
    blueprints,
    new HomeFactsService(ha),
    {} as FlowsService,
    editor,
    {} as EntriesService,
    repository,
  );
  const own = new OwnBlueprintsService(
    blueprints,
    checker,
    flows,
    editor,
    new MemoryOwnHistoryRepository(),
    { invalidate: jest.fn() } as unknown as HomeSnapshotService,
    { find: () => Promise.resolve([]) } as unknown as BlueprintStandStillService,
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

  return { own, editor, save, recipe, unfinished };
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
