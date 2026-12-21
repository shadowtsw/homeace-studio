import { Logger } from "@nestjs/common";

import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { EditorService } from "../editor/editor.service";
import { HaEditorRepository } from "../editor/repositories/ha-editor.repository";
import { HA_REST_PATH } from "../ha/ha.constants";
import type { VersionsService } from "../versions/versions.service";
import { BlueprintsService } from "./blueprints.service";
import { runCheck } from "./check/blueprint-check";
import { BlueprintCheckerService } from "./check/blueprint-checker.service";
import { FlowCheckService } from "./flow-check.service";
import { ImportReplaceService } from "./import-replace.service";
import { HaBlueprintRepository } from "./repositories/ha-blueprint.repository";

const PATH = "s131/replace_me.yaml";

/** A forum blueprint as text: one value "Word"; `more` adds keys or inputs. */
function text({ more = "", inputs = "" }: { more?: string; inputs?: string } = {}): string {
  return [
    "blueprint:",
    "  name: Replace me",
    "  author: s131",
    "  domain: automation",
    "  input:",
    "    word:",
    "      name: Word",
    "      selector:",
    "        text: {}",
    inputs,
    "triggers:",
    "  - trigger: event",
    "    event_type: s131_never",
    "actions:",
    "  - event: s131",
    "    event_data:",
    "      w: !input word",
    more,
  ]
    .filter((line) => line !== "")
    .join("\n");
}
const MORE = ["    more:", "      name: More", "      selector:", "        text: {}"].join("\n");

async function setup() {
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
  const service = new ImportReplaceService(
    blueprints,
    checker,
    editor,
    new FlowCheckService(repository),
  );

  await blueprints.importText({ text: text(), path: PATH, allowOverride: false });
  const body = {
    id: "s131_hall",
    alias: "Hall",
    use_blueprint: { path: PATH, input: { word: "x" } },
  };
  await rest.post({ path: `${HA_REST_PATH.automationConfig}s131_hall`, body });
  const save = jest.spyOn(blueprints, "save");
  const inputsNow = async () => {
    const { checked } = await blueprints.read({ domain: "automation", path: PATH });
    return checked.isOk ? checked.recipe.ingredients.map((item) => item.key) : [];
  };
  return { service, save, blueprints, inputsNow };
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
  jest
    .spyOn(globalThis, "structuredClone")
    .mockImplementation(<T>(value: T): T =>
      value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T),
    );
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("replacing a blueprint from outside asks HA about its automations first (0.17.3, Fund 82)", () => {
  it("names one that would lack a value and one HA would not load; one that fits says nothing", async () => {
    const { service, save } = await setup();
    const entityId = "automation.hall";

    expect(await service.plan({ text: text({ inputs: MORE }), path: PATH })).toEqual([
      { entityId, missing: ["more"], refusal: null },
    ]);
    expect(
      await service.plan({ text: text({ more: "mode: queued\nmax: 1" }), path: PATH }),
    ).toEqual([
      {
        entityId,
        missing: [],
        refusal: "Replace me: max: value must be at least 2",
        why: { kind: "runSetting", setting: "max", value: "1", name: "Replace me" },
      },
    ]);
    expect(await service.plan({ text: text(), path: PATH })).toEqual([
      { entityId, missing: [], refusal: null },
    ]);
    expect(await service.plan({ text: text(), path: "s131/nothing_here.yaml" })).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  });

  it("replaces only when every automation that would stand still was named", async () => {
    const { service, save, inputsNow } = await setup();
    const next = { text: text({ inputs: MORE }), path: PATH };

    await expect(service.replace({ ...next, allowStill: [] })).rejects.toMatchObject({
      status: 409,
      response: { message: "BLUEPRINT_REPLACE_STILL", params: { entityId: "automation.hall" } },
    });
    expect(save).not.toHaveBeenCalled();
    expect(await inputsNow()).toEqual(["word"]);

    await service.replace({ ...next, allowStill: ["automation.hall"] });
    expect(await inputsNow()).toEqual(["word", "more"]);
  });
});
