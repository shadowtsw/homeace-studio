import { Logger } from "@nestjs/common";

import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { EditorService } from "../editor/editor.service";
import { HaEditorRepository } from "../editor/repositories/ha-editor.repository";
import { HA_COMMAND, HA_REST_PATH } from "../ha/ha.constants";
import type { VersionsService } from "../versions/versions.service";
import { BlueprintsService } from "./blueprints.service";
import { runCheck } from "./check/blueprint-check";
import { BlueprintCheckerService } from "./check/blueprint-checker.service";
import { FlowCheckService } from "./flow-check.service";
import { ImportReplaceService } from "./import-replace.service";
import { HaBlueprintRepository } from "./repositories/ha-blueprint.repository";
import type { UncountedFlow } from "./stand-still";
import type { BlueprintStandStillService } from "./stand-still.service";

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
/**
 * The same blueprint with a place for own steps ("Then") and a trigger that has the ID `id`.
 */
function asking(id: string): string {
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
    "    then:",
    "      name: Then",
    "      default: []",
    "      selector:",
    "        action: {}",
    "triggers:",
    "  - trigger: event",
    "    event_type: s131_never",
    `    id: ${id}`,
    "actions:",
    "  - event: s131",
    "    event_data:",
    "      w: !input word",
    "  - sequence: !input then",
  ].join("\n");
}
/** Own steps that only run for the trigger with the ID "first". */
const ASKS_FIRST = [
  { if: [{ condition: "trigger", id: "first" }], then: [{ event: "s131_then" }] },
];
/** An input nobody has to fill in. */
const EXTRA = [
  "    extra:",
  "      name: Extra",
  "      default: z",
  "      selector:",
  "        text: {}",
].join("\n");
const MORE = ["    more:", "      name: More", "      selector:", "        text: {}"].join("\n");

async function setup({ first = text() }: { first?: string } = {}) {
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
  // What HA leaves out of a file's users (standing still, disabled in HA), as the check-up reads it
  const uncounted: UncountedFlow[] = [];
  const standStill = { uncounted: () => Promise.resolve(uncounted) };
  const service = new ImportReplaceService(
    blueprints,
    standStill as unknown as BlueprintStandStillService,
    checker,
    editor,
    new FlowCheckService(repository),
  );

  await blueprints.importText({ text: first, path: PATH, allowOverride: false });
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
  return { service, save, blueprints, inputsNow, fake, rest, uncounted };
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

describe("… and names own steps that ask for a trigger ID the new text lacks (0.17.3, Fund 82)", () => {
  const entityId = "automation.hall";
  const fill = (rest: DemoHaRestService, then: unknown) =>
    rest.post({
      path: `${HA_REST_PATH.automationConfig}s131_hall`,
      body: {
        id: "s131_hall",
        alias: "Hall",
        use_blueprint: { path: PATH, input: { word: "x", then } },
      },
    });

  it("says the place and the ID; it goes on loading, so it is no standing still", async () => {
    const { service, rest, save } = await setup({ first: asking("first") });
    await fill(rest, ASKS_FIRST);

    const rows = await service.plan({ text: asking("second"), path: PATH });

    expect(rows).toEqual([
      { entityId, missing: [], refusal: null, lostAsks: [{ key: "then", ids: ["first"] }] },
    ]);
    expect(save).not.toHaveBeenCalled();
    // A hint, no lock: replacing goes on without naming it
    await expect(
      service.replace({ text: asking("second"), path: PATH, allowStill: [] }),
    ).resolves.toMatchObject({ path: PATH });
  });

  it("says nothing while the new text keeps the ID, or when the blueprint never had it", async () => {
    const { service, rest } = await setup({ first: asking("first") });
    await fill(rest, ASKS_FIRST);
    expect(await service.plan({ text: asking("first"), path: PATH })).toEqual([
      { entityId, missing: [], refusal: null },
    ]);

    await fill(rest, [{ if: [{ condition: "trigger", id: "never_there" }], then: [] }]);
    expect(await service.plan({ text: asking("second"), path: PATH })).toEqual([
      { entityId, missing: [], refusal: null },
    ]);
  });

  it("names own steps whose place the new text no longer has, and an own value without effect (Fund 2 of the counter-review)", async () => {
    const { service, rest, save } = await setup({ first: asking("first") });
    await fill(rest, ASKS_FIRST);

    // The place "Then" is gone: HA loads the automation, its own steps never run again
    expect(await service.plan({ text: text(), path: PATH })).toEqual([
      {
        entityId,
        missing: [],
        refusal: null,
        unused: [{ key: "then", name: "Then", isPlace: true }],
      },
    ]);
    // The same when the new text has the place under another key
    const renamed = asking("first")
      .replace("    then:", "    after:")
      .replace("!input then", "!input after");
    expect(await service.plan({ text: renamed, path: PATH })).toEqual([
      {
        entityId,
        missing: [],
        refusal: null,
        unused: [{ key: "then", name: "Then", isPlace: true }],
      },
    ]);
    // A hint, no lock
    await expect(
      service.replace({ text: text(), path: PATH, allowStill: [] }),
    ).resolves.toMatchObject({ path: PATH });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("an own value for an ingredient that goes is named as a value; an empty place is not", async () => {
    const { service, rest } = await setup({
      first: asking("first").replace("    then:", `${EXTRA}\n    then:`),
    });
    await rest.post({
      path: `${HA_REST_PATH.automationConfig}s131_hall`,
      body: {
        id: "s131_hall",
        alias: "Hall",
        use_blueprint: { path: PATH, input: { word: "x", extra: "y", then: [] } },
      },
    });

    expect(await service.plan({ text: text(), path: PATH })).toEqual([
      {
        entityId,
        missing: [],
        refusal: null,
        unused: [{ key: "extra", name: "Extra", isPlace: false }],
      },
    ]);
  });

  // Fund 5 of the counter-review of Session 154: with a file HomeAce cannot read, lost own steps were
  // an own value "without effect" under its key, and lost trigger IDs were missing without a word
  it("says that it cannot read the blueprint so far: places and trigger IDs are not known then", async () => {
    const { service, rest, blueprints } = await setup({ first: asking("first") });
    await fill(rest, ASKS_FIRST);
    jest
      .spyOn(blueprints, "read")
      .mockResolvedValue({ checked: { isOk: false } } as Awaited<
        ReturnType<typeof blueprints.read>
      >);

    expect(await service.plan({ text: text(), path: PATH })).toEqual([
      {
        entityId,
        missing: [],
        refusal: null,
        unused: [{ key: "then", name: "then", isPlace: false }],
        isOldUnread: true,
      },
    ]);
    // Nothing goes with the new text: the row still says that nobody could look
    expect(await service.plan({ text: asking("second"), path: PATH })).toEqual([
      { entityId, missing: [], refusal: null, isOldUnread: true },
    ]);
  });

  it("an automation disabled in HA is on the file too: HA does not name it, the row is there", async () => {
    const { service, rest, fake, uncounted } = await setup({ first: asking("first") });
    await fill(rest, ASKS_FIRST);
    fake.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: entityId, disabled_by: "user" },
    });
    uncounted.push({ entityId, domain: "automation", path: PATH, reason: "disabled" });

    expect(await service.plan({ text: asking("second"), path: PATH })).toEqual([
      { entityId, missing: [], refusal: null, lostAsks: [{ key: "then", ids: ["first"] }] },
    ]);
    expect(await service.plan({ text: text({ inputs: MORE }), path: PATH })).toEqual([
      {
        entityId,
        missing: ["more"],
        refusal: null,
        // That text has no place "Then" either: its own steps are named as lost
        unused: [{ key: "then", name: "Then", isPlace: true }],
      },
    ]);
  });
});
