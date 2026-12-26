import { Logger, NotFoundException } from "@nestjs/common";
import type { HomeSnapshotService } from "../../snapshot/home-snapshot.service";

import {
  recipeFromAutomation,
  withThingsAsIngredients,
  type Recipe,
} from "../../core/blueprints/recipe/recipe";
import { makeSlot } from "../../core/blueprints/recipe/ownEdit";
import { createDemoHome } from "../../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../../demo/demo-ha.services";
import { FakeHa } from "../../demo/fake-ha";
import { EditorService } from "../../editor/editor.service";
import { FlowWriteGate } from "../../editor/flow-write-gate";
import type { FlowsService } from "../../editor/flows.service";
import { HaEditorRepository } from "../../editor/repositories/ha-editor.repository";
import type { EntriesService } from "../../entries/entries.service";
import { HA_COMMAND, HA_REST_PATH } from "../../ha/ha.constants";
import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import { HomeFactsService } from "../../lookups/home-facts.service";
import type { VersionsService } from "../../versions/versions.service";
import { BlueprintFlowsService } from "../blueprint-flows.service";
import { BlueprintsService } from "../blueprints.service";
import { runCheck } from "../check/blueprint-check";
import { FlowCheckService } from "../flow-check.service";
import { BlueprintCheckerService } from "../check/blueprint-checker.service";
import { HaBlueprintRepository } from "../repositories/ha-blueprint.repository";
import { MemoryOwnHistoryRepository } from "../repositories/memory-own-history.repository";
import { DisabledFlowFiles } from "../../editor/disabled-flow-files";
import { disabledFlowsOf } from "../disabled-flows";
import { STAND_STILL_REASON, type DisabledFlow, type StandStill } from "../stand-still";
import type { BlueprintStandStillService } from "../stand-still.service";
import { frozenRecipe, type CopyLanguage } from "./frozen-copy";
import { MAX_OWN_VERSIONS, type OwnHistory } from "./own-history";
import { OwnHistoryBrokenError } from "./own-history-broken.error";
import { OwnAsksService } from "./own-asks.service";
import { OwnBlueprintsService } from "./own-blueprints.service";
import { OwnLocksService } from "./own-locks.service";
import { OwnCopiesService } from "./own-copies.service";
import { OwnVersionMarksService, withVersionMarks } from "./own-version-marks";
import { olderVersionsOf } from "../../checkup/checkup.service";

const DOMAIN = "automation" as const;
const MAIN = "homeace/hall_light.yaml";
const COPY = "homeace/hall_light_v1.yaml";
const VALUES = { motion: "binary_sensor.terrace_motion", light: { entity_id: "light.terrace" } };

function setup(maxLength?: number) {
  const fake = new FakeHa(createDemoHome());
  const ha = new DemoHaConnectionService(fake);
  const rest = new DemoHaRestService(fake);
  // The check in-process; the JSON copy stands for the worker's (blueprints.service.spec.ts)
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
  const histories = new MemoryOwnHistoryRepository(undefined, maxLength);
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
  /** How often a write made the home snapshot read again (the check-up must see it at once). */
  let invalidated = 0;
  const snapshots = {
    invalidate: () => {
      invalidated += 1;
    },
  } as unknown as HomeSnapshotService;
  /** Flows standing still (the check-up's list); none unless a test says so. */
  const standing: StandStill[] = [];
  /** Flows disabled in HA (Fund 85 b), read like the service does: registry and stored config. */
  const disabled = async (): Promise<DisabledFlow[]> =>
    disabledFlowsOf(
      await new DisabledFlowFiles(new HaEditorRepository(ha, rest), ha).storedOf(
        await ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList }),
      ),
    );
  const standStill = {
    find: () => Promise.resolve(standing),
    uncounted: async () => [...standing, ...(await disabled())],
  } as unknown as BlueprintStandStillService;
  const own = new OwnBlueprintsService(
    blueprints,
    checker,
    flows,
    editor,
    histories,
    snapshots,
    standStill,
    new FlowCheckService(repository),
    new OwnCopiesService(blueprints, checker, histories),
    locks,
  );
  const marks = new OwnVersionMarksService(histories);

  /** A recipe from the demo's motion light, under another name. */
  async function recipe(): Promise<Recipe> {
    const view = await blueprints.read({ domain: DOMAIN, path: "demo/light_on_motion.yaml" });
    if (!view.checked.isOk) throw new Error("demo blueprint refused");
    return { ...view.checked.recipe, name: "Hall light" };
  }

  /** Version 2: "wait" becomes required, so an automation without it would stand still. */
  async function version2(): Promise<Recipe> {
    const first = await recipe();
    return {
      ...first,
      ingredients: first.ingredients.map((item) => {
        if (item.key !== "wait") return item;
        const required = { ...item, role: "required" as const };
        delete required.default;
        return required;
      }),
    };
  }

  /** An automation on a blueprint file, saved the way HA's own dialog does. */
  async function automationOn(path: string, id = "own1", input: object = VALUES): Promise<string> {
    await rest.post({
      path: HA_REST_PATH.automationConfig + id,
      body: { id, alias: `Hall ${id}`, use_blueprint: { path, input } },
    });
    const registry = await ha.call<HaEntityRegistryEntry[]>({
      type: HA_COMMAND.entityRegistryList,
    });
    const entityId = registry.find((entry) => entry.unique_id === id)?.entity_id;
    if (!entityId) throw new Error(`no entity for ${id}`);
    return entityId;
  }

  const storedPath = async (id = "own1"): Promise<unknown> => {
    const stored = await rest.get<{ use_blueprint: { path: string } }>(
      HA_REST_PATH.automationConfig + id,
    );
    return stored?.use_blueprint.path;
  };

  /** A plain automation (no blueprint), saved the way HA's own dialog does. */
  async function plainAutomation(
    id = "plain1",
    alias?: string,
  ): Promise<{ entityId: string; config: object }> {
    const wait = alias ? { delay: { minutes: 2 }, alias } : { delay: { minutes: 2 } };
    const config = {
      id,
      alias: "Terrace light",
      description: "On when someone comes",
      triggers: [{ trigger: "state", entity_id: "binary_sensor.terrace_motion", to: "on" }],
      actions: [{ action: "light.turn_on", target: { entity_id: "light.terrace" } }, wait],
      mode: "restart",
    };
    await rest.post({ path: HA_REST_PATH.automationConfig + id, body: config });
    const registry = await ha.call<HaEntityRegistryEntry[]>({
      type: HA_COMMAND.entityRegistryList,
    });
    const entityId = registry.find((entry) => entry.unique_id === id)?.entity_id;
    if (!entityId) throw new Error(`no entity for ${id}`);
    return { entityId, config };
  }

  /** "Blueprint daraus machen" as the app does it: things become required ingredients. */
  function recipeFrom(config: object) {
    const plain = recipeFromAutomation({
      config: config as Record<string, unknown>,
      domain: DOMAIN,
    });
    return withThingsAsIngredients({ recipe: plain, nameOf: (thing) => String(thing.value) });
  }

  /** Writes the main file the way another tool would: past HomeAce and its history. */
  async function changeOutside(path = MAIN): Promise<void> {
    const first = await recipe();
    const changed = {
      ...first,
      ingredients: first.ingredients.map((item) =>
        item.key === "wait" ? { ...item, default: 77 } : item,
      ),
    };
    const checked = await checker.check({ recipe: changed });
    if (!checked.isOk) throw new Error("outside change refused");
    await blueprints.save({ domain: DOMAIN, path, yaml: checked.yaml, allowOverride: true });
  }

  /** Writes the main file past HomeAce so that its gate refuses it (a key it does not know). */
  async function breakOutside(path = MAIN): Promise<void> {
    const checked = await checker.check({ recipe: await recipe() });
    if (!checked.isOk) throw new Error("recipe refused");
    const yaml = checked.yaml.replace("blueprint:\n", "blueprint:\n  homeace_unknown: 1\n");
    await blueprints.save({ domain: DOMAIN, path, yaml, allowOverride: true });
  }

  const storedConfig = (id: string) =>
    rest.get<Record<string, unknown>>(HA_REST_PATH.automationConfig + id);

  /** Deletes an automation the way HA's own dialog does. */
  const removeAutomation = (id = "own1") => rest.delete(HA_REST_PATH.automationConfig + id);

  return {
    own,
    flows,
    marks,
    blueprints,
    checker,
    versions,
    recipe,
    version2,
    automationOn,
    storedPath,
    plainAutomation,
    recipeFrom,
    storedConfig,
    changeOutside,
    breakOutside,
    removeAutomation,
    standing,
    standStill,
    disable: (entityId: string) =>
      ha.call({
        type: HA_COMMAND.entityRegistryUpdate,
        payload: { entity_id: entityId, disabled_by: "user" },
      }),
    editor,
    histories,
    gate,
    rest,
    invalidated: () => invalidated,
  };
}

/** Lets a promise run until it settles or waits on something: a few rounds of the event loop. */
async function runUntilItWaits(promise: Promise<unknown>): Promise<void> {
  let isSettled = false;
  const settle = () => (isSettled = true);
  promise.then(settle, settle);
  for (let round = 0; round < 50 && !isSettled; round += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
  // Jest runs the code in its own realm; structuredClone makes objects of the outer one, which the
  // gate refuses as no plain objects. In the worker both are one realm.
  jest
    .spyOn(globalThis, "structuredClone")
    .mockImplementation(<T>(value: T): T =>
      value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T),
    );
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("OwnBlueprintsService", () => {
  it("finds a free file name without asking HA who uses each blueprint (R1-F5)", async () => {
    const { own, blueprints, recipe } = setup();
    const list = jest.spyOn(blueprints, "list");
    const users = jest.spyOn(blueprints, "users");

    const saved = await own.create({ recipe: await recipe() });

    expect(saved.path).toBe(MAIN);
    expect(list).not.toHaveBeenCalled();
    expect(users).not.toHaveBeenCalled();
  });

  it("saves a recipe as an own blueprint, never over another file", async () => {
    const { own, recipe } = setup();

    const first = await own.create({ recipe: await recipe(), note: "<b>Erste</b> Fassung" });
    const second = await own.create({ recipe: await recipe() });

    expect([first.path, first.isOwn, second.path]).toEqual([
      MAIN,
      true,
      "homeace/hall_light_2.yaml",
    ]);
    expect((await own.versions({ domain: DOMAIN, path: MAIN })).versions).toEqual([
      { number: 1, at: expect.any(String) as string, note: "Erste Fassung", path: MAIN, users: [] },
    ]);
  });

  it("keeps author and an http(s) source the owner typed, cut; refuses any other source (card Identität)", async () => {
    const { own, blueprints, recipe } = setup();
    const typed = {
      ...(await recipe()),
      author: "Anna",
      sourceUrl: "https://example.org/hall.yaml",
    };
    const saved = await own.create({ recipe: typed });
    const view = await blueprints.read({ domain: DOMAIN, path: saved.path });
    expect(
      view.checked.isOk && [view.checked.recipe.author, view.checked.recipe.sourceUrl],
    ).toEqual(["Anna", "https://example.org/hall.yaml"]);

    // Query and fragment are cut when the recipe is read (storedSourceUrl), like on import
    const cut = await own.create({
      recipe: { ...typed, sourceUrl: "https://example.org/hall.yaml?token=x#top" },
    });
    expect(cut.sourceUrl).toBe("https://example.org/hall.yaml");

    // http too (owner 15.12.: one rule for every source link)
    const plain = await own.create({
      recipe: { ...typed, sourceUrl: "http://example.org/hall.yaml" },
    });
    expect(plain.sourceUrl).toBe("http://example.org/hall.yaml");

    for (const sourceUrl of ["ftp://example.org/hall.yaml", "javascript:alert(1)"]) {
      await expect(own.create({ recipe: { ...typed, sourceUrl } })).rejects.toMatchObject({
        response: { message: "VALIDATION_FAILED" },
      });
      await expect(
        own.update({
          domain: DOMAIN,
          path: saved.path,
          recipe: { ...typed, sourceUrl },
          stayOn: [],
          allowDrop: [],
          language: "de",
        }),
      ).rejects.toMatchObject({ response: { message: "VALIDATION_FAILED" } });
    }
  });

  it("starts the versions of an own blueprint made elsewhere with its content", async () => {
    const { own } = setup();

    const view = await own.versions({ domain: DOMAIN, path: "homeace/evening_light.yaml" });

    expect(view.versions.map((version) => [version.number, version.path])).toEqual([
      [1, "homeace/evening_light.yaml"],
    ]);
  });

  it("plans a new version: values that would be missing per automation", async () => {
    const { own, blueprints, recipe, version2, automationOn } = setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);
    const read = await blueprints.read({ domain: DOMAIN, path: MAIN });

    const plan = await own.plan({ domain: DOMAIN, path: MAIN, recipe: await version2() });

    expect(plan).toEqual({
      rows: [{ entityId, missing: ["wait"], unused: [] }],
      next: 2,
      outside: null,
      dropping: [],
      unchanged: null,
      current: 1,
      currentRecipe: read.checked.isOk ? read.checked.recipe : null,
      fileHash: read.fileHash,
      isUnreadable: false,
      unknownName: null,
      nameHints: [],
    });
    expect(read.fileHash).toEqual(expect.any(String));
  });

  it("names the own steps that ask for a trigger ID the next version renames (Session 140)", async () => {
    const { own, blueprints, recipe, automationOn, standStill, editor, histories } = setup();
    const first = await recipe();
    const withId = (id: string): Recipe => {
      const [trigger, ...rest] = first.flow.triggers as Record<string, unknown>[];
      return { ...first, flow: { ...first.flow, triggers: [{ ...trigger, id }, ...rest] } };
    };
    await own.create({ recipe: withId("motion_on") });
    const asking = [{ condition: "trigger", id: "motion_on" }];
    const entityId = await automationOn(MAIN, "own1", {
      ...VALUES,
      also_do: [{ if: asking, then: [{ action: "light.turn_on" }] }],
    });
    await automationOn(MAIN, "own2");
    const asks = new OwnAsksService(blueprints, standStill, editor, histories);

    expect(await asks.asks({ domain: DOMAIN, path: MAIN })).toEqual([
      { entityId, places: [{ key: "also_do", ids: ["motion_on"] }] },
    ]);
    const plan = await own.plan({ domain: DOMAIN, path: MAIN, recipe: withId("motion") });
    expect(plan.rows.find((row) => row.entityId === entityId)?.lostAsks).toEqual([
      { key: "also_do", ids: ["motion_on"] },
    ]);
    expect(plan.rows.filter((row) => row.lostAsks)).toHaveLength(1);
    const same = await own.plan({ domain: DOMAIN, path: MAIN, recipe: withId("motion_on") });
    expect(same.rows.some((row) => row.lostAsks)).toBe(false);
  });

  it("saving answers the hash of the file as written, null when it could not be read back", async () => {
    const { own, blueprints, recipe, version2 } = setup();
    const ref = { domain: DOMAIN, path: MAIN };
    const hashInHa = async () => (await blueprints.read(ref)).fileHash;
    const created = await own.create({ recipe: await recipe() });
    expect([created.path, created.fileHash]).toEqual([MAIN, await hashInHa()]);

    const update = { ...ref, stayOn: [], allowDrop: [], language: "en" as const };
    const saved = await own.update({ ...update, recipe: await version2() });
    expect(saved.fileHash).toEqual(await hashInHa());
    expect(saved.fileHash).not.toBe(created.fileHash);

    // Home Assistant busy right after writing, twice
    const save = blueprints.save.bind(blueprints);
    jest.spyOn(blueprints, "save").mockImplementationOnce(async (options) => {
      await save(options);
      const busy = new Error("BLUEPRINT_BUSY");
      jest.spyOn(blueprints, "readFile").mockRejectedValueOnce(busy).mockRejectedValueOnce(busy);
    });
    expect((await own.update({ ...update, recipe: await recipe() })).fileHash).toBeNull();
  });

  it("plans against the newest version a second tab saved meanwhile (R36-2)", async () => {
    const { own, blueprints, recipe, version2 } = setup();
    await own.create({ recipe: await recipe() });
    const opened = await blueprints.read({ domain: DOMAIN, path: MAIN });
    const update = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [],
      allowDrop: [],
      language: "en" as const,
    };
    await own.update({ ...update, recipe: await version2() });

    const plan = await own.plan({ domain: DOMAIN, path: MAIN, recipe: await recipe() });

    expect([plan.current, plan.next, plan.outside]).toEqual([2, 3, null]);
    expect(plan.fileHash).not.toBe(opened.fileHash);
    const wait = plan.currentRecipe?.ingredients.find((item) => item.key === "wait");
    expect(wait?.role).toBe("required");
  });

  it("freezes the version so far for automations that stay on it, then overwrites the main file", async () => {
    const { own, blueprints, versions, recipe, version2, automationOn, storedPath } = setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);

    const view = await own.update({
      domain: DOMAIN,
      path: MAIN,
      recipe: await version2(),
      note: "Warten ist Pflicht",
      stayOn: [entityId],
      allowDrop: [],
      language: "de",
    });

    expect(await storedPath()).toBe(COPY);
    expect(versions.closeOpen).toHaveBeenCalledWith(entityId);
    expect(view.versions.map((version) => [version.number, version.path, version.users])).toEqual([
      [1, COPY, [entityId]],
      [2, MAIN, []],
    ]);
    const copy = (await blueprints.list()).find((item) => item.path === COPY);
    expect(copy?.name).toBe("Hall light (Version 1)");
    expect(copy?.description).toMatch(/^Version 1 von „Hall light“, eingefroren/);
    const main = await blueprints.read({ domain: DOMAIN, path: MAIN });
    const wait = main.checked.isOk
      ? main.checked.recipe.ingredients.find((item) => item.key === "wait")
      : undefined;
    expect(wait?.role).toBe("required");
  });

  it("lists automations on older versions with what moving them onto the newest needs", async () => {
    const { own, recipe, version2, automationOn } = setup();
    await own.create({ recipe: await recipe() });
    const staying = await automationOn(MAIN, "own1");
    // Going along: it has the value version 2 requires (one without it is refused, review 16.12., 5)
    const moving = await automationOn(MAIN, "own2", { ...VALUES, wait: 30 });
    const update = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [staying],
      language: "en" as const,
      allowDrop: [],
    };
    await own.update({ ...update, recipe: await version2() });

    const behind = await own.behind({ domain: DOMAIN, path: MAIN });

    expect(behind).toEqual([
      { entityId: staying, number: 1, missing: ["wait"], unused: [], refusal: null },
    ]);
    expect(behind.some((row) => row.entityId === moving)).toBe(false);
  });

  it("names the own steps that ask for a trigger ID the newest version lacks when moving, either way", async () => {
    const { own, recipe, automationOn } = setup();
    const first = await recipe();
    const withId = (id: string): Recipe => {
      const [trigger, ...rest] = first.flow.triggers as Record<string, unknown>[];
      return { ...first, flow: { ...first.flow, triggers: [{ ...trigger, id }, ...rest] } };
    };
    const asking = (id: string) => ({
      ...VALUES,
      also_do: [{ if: [{ condition: "trigger", id }], then: [{ action: "light.turn_on" }] }],
    });
    const update = { domain: DOMAIN, path: MAIN, language: "en" as const, allowDrop: [] };
    await own.create({ recipe: withId("motion_on") });
    const onOne = await automationOn(MAIN, "own1", asking("motion_on"));
    await own.update({ ...update, stayOn: [onOne], recipe: withId("motion") });
    const lostOf = async (entityId: string) =>
      (await own.behind({ domain: DOMAIN, path: MAIN })).find((row) => row.entityId === entityId)
        ?.lostAsks;
    expect(await lostOf(onOne)).toEqual([{ key: "also_do", ids: ["motion_on"] }]);

    const onTwo = await automationOn(MAIN, "own2", asking("motion"));
    const plain = await automationOn(MAIN, "own3");
    // Version 3 is version 1 again: back for the one on version 2, nothing lost for the one on 1
    await own.update({ ...update, stayOn: [onTwo, plain], recipe: withId("motion_on") });

    expect(await lostOf(onTwo)).toEqual([{ key: "also_do", ids: ["motion"] }]);
    expect(await lostOf(onOne)).toBeUndefined();
    expect(await lostOf(plain)).toBeUndefined();
    const behind = await own.behind({ domain: DOMAIN, path: MAIN });
    expect(behind.map((row) => [row.entityId, row.number]).sort()).toEqual(
      [
        [onOne, 1],
        [onTwo, 2],
        [plain, 2],
      ].sort(),
    );
  });

  it("marks list rows of own files with the version they hold and their main file", async () => {
    const { own, marks, blueprints, recipe, version2, automationOn } = setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);
    const update = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [entityId],
      language: "en" as const,
      allowDrop: [],
    };
    await own.update({ ...update, recipe: await version2() });

    const rows = withVersionMarks(await blueprints.list(), await marks.marks());
    const byPath = new Map(rows.map((row) => [row.path, row.version]));

    const base = { latest: 2, mainPath: MAIN, name: "Hall light" };
    expect(byPath.get(MAIN)).toEqual({ ...base, number: 2 });
    expect(byPath.get(COPY)).toEqual({ ...base, number: 1 });
    expect(byPath.get("demo/light_on_motion.yaml")).toBeUndefined();
  });

  it("a missing frozen copy keeps its row and names its main file (review 16.12., 18)", () => {
    const mark = { latest: 2, mainPath: MAIN, name: "Hall light" };
    const marks = {
      automation: new Map([
        [MAIN, { ...mark, number: 2 }],
        [COPY, { ...mark, number: 1 }],
      ]),
      script: new Map(),
    };
    const missing = (path: string) => ({
      domain: DOMAIN,
      path,
      name: path,
      description: "",
      author: "",
      sourceUrl: "",
      inputCount: 0,
      isOwn: true,
      error: null,
      users: ["automation.still"],
      isMissing: true,
    });

    const [copy, main] = withVersionMarks([missing(COPY), missing(MAIN)], marks);

    expect(copy).toEqual({ ...missing(COPY), copyOf: MAIN });
    expect(main).toEqual(missing(MAIN));
  });

  it("moves an automation forward with the values the new version needs, and names the copy it left", async () => {
    const { own, recipe, version2, automationOn, storedPath, invalidated } = setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);
    const update = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [entityId],
      language: "en" as const,
      allowDrop: [],
    };
    await own.update({ ...update, recipe: await version2() });
    expect(invalidated()).toBe(1);

    await expect(own.moveFlow({ entityId, number: 2, values: VALUES })).rejects.toMatchObject({
      response: { message: "BLUEPRINT_VALUES_MISSING" },
    });
    const moved = await own.moveFlow({ entityId, number: 2, values: { ...VALUES, wait: 30 } });

    expect(moved).toEqual({ warnings: [], unusedCopy: COPY });
    expect(await storedPath()).toBe(MAIN);
    expect(invalidated()).toBe(2);
    await expect(own.moveFlow({ entityId, number: 1, values: VALUES })).rejects.toMatchObject({
      response: { message: "BLUEPRINT_VERSION_INVALID" },
    });

    await own.delete({ domain: DOMAIN, path: COPY });
    expect(invalidated()).toBe(3);
    const view = await own.versions({ domain: DOMAIN, path: MAIN });
    expect(view.versions.map((version) => [version.number, version.path])).toEqual([
      [1, null],
      [2, MAIN],
    ]);
  });

  // The rest of Fund 65: "Wert eintragen …" overwrote values changed in HA meanwhile, unseen
  it("moves nothing when HA has other values than the edits started from, and moves on purpose without", async () => {
    const { own, recipe, version2, automationOn, storedPath, storedConfig } = setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);
    const update = { domain: DOMAIN, path: MAIN, stayOn: [entityId], language: "en" as const };
    await own.update({ ...update, recipe: await version2(), allowDrop: [] });
    const before = { ...VALUES, motion: "binary_sensor.hall_motion" };

    await expect(
      own.moveFlow({ entityId, number: 2, values: { ...before, wait: 30 }, base: before }),
    ).rejects.toMatchObject({ response: { message: "FLOW_CHANGED_IN_HA" } });
    expect(await storedPath()).toBe(COPY);

    await own.moveFlow({ entityId, number: 2, values: { ...before, wait: 30 }, base: VALUES });
    expect(await storedPath()).toBe(MAIN);
    expect((await storedConfig("own1"))?.use_blueprint).toMatchObject({
      input: { motion: "binary_sensor.hall_motion", wait: 30 },
    });
  });

  it("deletes an own blueprint with its frozen copies and versions, refused while any is used (R36-12)", async () => {
    const { own, blueprints, recipe, version2, automationOn, removeAutomation, invalidated } =
      setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);
    const update = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [entityId],
      language: "en" as const,
      allowDrop: [],
    };
    await own.update({ ...update, recipe: await version2() });
    const before = invalidated();

    // Nothing runs on the main file, but the automation stays on the copy of version 1
    await expect(own.delete({ domain: DOMAIN, path: MAIN })).rejects.toMatchObject({
      response: { message: "BLUEPRINT_IN_USE", params: { path: MAIN, count: 1 } },
    });
    const paths = async () => (await blueprints.list()).map((item) => item.path);
    expect(await paths()).toEqual(expect.arrayContaining([MAIN, COPY]));
    expect(invalidated()).toBe(before);

    await removeAutomation();
    await own.delete({ domain: DOMAIN, path: MAIN });

    expect(await paths()).not.toContain(MAIN);
    expect(await paths()).not.toContain(COPY);
    expect(invalidated()).toBe(before + 1);
    // No versions left behind: the same name starts again at version 1
    await own.create({ recipe: await recipe() });
    const view = await own.versions({ domain: DOMAIN, path: MAIN });
    expect(view.versions.map((version) => [version.number, version.path])).toEqual([[1, MAIN]]);
  });

  it("refuses a new one named like a copy of a broken history before HA gets a file (counter-review G9)", async () => {
    const { own, blueprints, recipe, histories } = setup();
    const broken = new OwnHistoryBrokenError("automation-x.json.gz", "its frozen copy waits");
    jest.spyOn(histories, "requireNoBrokenMain").mockRejectedValue(broken);
    const saving = jest.spyOn(blueprints, "save");

    await expect(own.create({ recipe: await recipe() })).rejects.toBe(broken);

    expect(saving).not.toHaveBeenCalled();
  });

  it("counts the users of the main file and of every copy when refusing to delete", async () => {
    const { own, recipe, version2, automationOn } = setup();
    await own.create({ recipe: await recipe() });
    const staying = await automationOn(MAIN, "own1");
    await automationOn(MAIN, "own2", { ...VALUES, wait: 30 });
    const update = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [staying],
      language: "en" as const,
      allowDrop: [],
    };
    await own.update({ ...update, recipe: await version2() });

    await expect(own.delete({ domain: DOMAIN, path: MAIN })).rejects.toMatchObject({
      response: { params: { count: 2 } },
    });
  });

  // Fund 85 b: HA never sets up a disabled automation and does not name it as a user of the file
  it("an automation disabled in HA is in the save dialog, may stay, and keeps its file in use", async () => {
    const { own, blueprints, recipe, version2, automationOn, storedPath, disable } = setup();
    await own.create({ recipe: await recipe() });
    const on = await automationOn(MAIN, "own1");
    const off = await automationOn(MAIN, "own2");
    await disable(off);
    expect(await blueprints.users({ domain: DOMAIN, path: MAIN })).toEqual([on]);

    const plan = await own.plan({ domain: DOMAIN, path: MAIN, recipe: await version2() });
    expect(plan.rows.map((row) => row.entityId).sort()).toEqual([on, off].sort());

    // It may stay on version 1 like any other (both stay: version 2 needs a value they lack)
    const update = { domain: DOMAIN, path: MAIN, language: "en" as const, allowDrop: [] };
    await own.update({ ...update, recipe: await version2(), stayOn: [on, off] });
    expect(await storedPath("own2")).toBe(COPY);
    await expect(own.delete({ domain: DOMAIN, path: COPY })).rejects.toMatchObject({
      response: { message: "BLUEPRINT_IN_USE", params: { path: COPY, count: 2 } },
    });
  });

  it("counts flows standing still on a copy deleted outside HomeAce, also for the copy itself (review 16.12., 18; counter-review G4)", async () => {
    const { own, blueprints, recipe, version2, automationOn, standing } = setup();
    await own.create({ recipe: await recipe() });
    const staying = await automationOn(MAIN, "own1");
    const update = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [staying],
      language: "en" as const,
      allowDrop: [],
    };
    await own.update({ ...update, recipe: await version2() });
    // The copy was deleted in HA's file editor: HA lists it no more, the automation stands still
    const gone = () => Promise.reject(new NotFoundException());
    const users = blueprints.users.bind(blueprints);
    jest
      .spyOn(blueprints, "users")
      .mockImplementation((ref) => (ref.path === COPY ? gone() : users(ref)));
    const remove = blueprints.delete.bind(blueprints);
    jest
      .spyOn(blueprints, "delete")
      .mockImplementation((ref) => (ref.path === COPY ? gone() : remove(ref)));
    standing.push({
      entityId: staying,
      domain: DOMAIN,
      path: COPY,
      blueprintName: "hall_light_v1.yaml",
      reason: STAND_STILL_REASON.missing,
    });

    await expect(own.delete({ domain: DOMAIN, path: MAIN })).rejects.toMatchObject({
      response: { message: "BLUEPRINT_IN_USE", params: { count: 1 } },
    });
    const before = await own.versions({ domain: DOMAIN, path: MAIN });
    expect(before.versions).toHaveLength(2);
    // Its version counts the flow as a user, so "Datei entfernen" is not offered
    expect(before.versions[0]).toMatchObject({ path: COPY, users: [staying] });
    await expect(own.delete({ domain: DOMAIN, path: COPY })).rejects.toMatchObject({
      response: { message: "BLUEPRINT_IN_USE", params: { path: COPY, count: 1 } },
    });
    expect((await own.versions({ domain: DOMAIN, path: MAIN })).versions[0].path).toBe(COPY);

    // Once nothing stands still on it: gone already, its version keeps no file
    standing.length = 0;
    await own.delete({ domain: DOMAIN, path: COPY });
    const view = await own.versions({ domain: DOMAIN, path: MAIN });
    expect(view.versions.map((row) => [row.number, row.path])).toEqual([
      [1, null],
      [2, MAIN],
    ]);
  });

  it("writes a removed copy again from its stored version (Rückgängig, R36-14)", async () => {
    const { own, blueprints, recipe, version2, automationOn, removeAutomation } = setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);
    const update = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [entityId],
      language: "en" as const,
      allowDrop: [],
    };
    await own.update({ ...update, recipe: await version2() });
    await removeAutomation();
    await own.delete({ domain: DOMAIN, path: COPY });

    const path = await own.restoreCopy({ domain: DOMAIN, path: MAIN, number: 1, language: "en" });

    expect(path).toBe(COPY);
    expect((await blueprints.list()).map((item) => item.path)).toContain(COPY);
    const view = await own.versions({ domain: DOMAIN, path: MAIN });
    expect(view.versions.map((version) => [version.number, version.path])).toEqual([
      [1, COPY],
      [2, MAIN],
    ]);
    await expect(
      own.restoreCopy({ domain: DOMAIN, path: MAIN, number: 2, language: "en" }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_VERSION_INVALID" } });
    await expect(
      own.restoreCopy({ domain: DOMAIN, path: COPY, number: 1, language: "en" }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_PATH_INVALID" } });
    await expect(
      own.restoreCopy({ domain: DOMAIN, path: MAIN, number: 9, language: "en" }),
    ).rejects.toMatchObject({ response: { message: "VERSION_NOT_FOUND" } });
  });

  it("two saves at once run one after the other: one copy, the history knows it (review 16.12., 19)", async () => {
    const { own, blueprints, recipe, version2, automationOn, storedPath } = setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);
    const update = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [entityId],
      language: "en" as const,
      allowDrop: [],
    };

    const both = await Promise.allSettled([
      own.update({ ...update, recipe: await version2() }),
      own.update({ ...update, recipe: await recipe() }),
    ]);

    // The second finds the automation on the copy already: it no longer runs on the main file
    expect(both.map((item) => item.status)).toEqual(["fulfilled", "rejected"]);
    // Its own reason, not "not made from a blueprint"
    expect(both[1]).toMatchObject({
      reason: {
        response: { message: "BLUEPRINT_ON_OTHER_VERSION", params: { entityId } },
      },
    });
    const copies = (await blueprints.list()).filter((item) =>
      item.path.startsWith("homeace/hall_light_v"),
    );
    expect(copies.map((item) => item.path)).toEqual([COPY]);
    expect(await storedPath()).toBe(COPY);
    const view = await own.versions({ domain: DOMAIN, path: MAIN });
    expect(view.versions.map((row) => [row.number, row.path])).toEqual([
      [1, COPY],
      [2, MAIN],
    ]);
  });

  it("a value saved in a second tab while the next version is saved is never lost (Fund 81)", async () => {
    const { own, flows, editor, recipe, version2, automationOn, storedConfig } = setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);
    const changed = { ...VALUES, wait: 42 };
    // The second tab saves right after the save read this automation's values (Session 128: in
    // the same quarter second); it waits for the save, or it would be overwritten
    const readUse = editor.getBlueprintUse.bind(editor);
    const other: { saving?: Promise<unknown> } = {};
    jest.spyOn(editor, "getBlueprintUse").mockImplementation(async (id) => {
      const use = await readUse(id);
      if (!other.saving) {
        other.saving = flows.changeValues({ entityId, values: changed, base: VALUES });
        await runUntilItWaits(other.saving);
      }
      return use;
    });

    await own.update({
      domain: DOMAIN,
      path: MAIN,
      recipe: await version2(),
      stayOn: [entityId],
      allowDrop: [],
      language: "de",
    });
    await other.saving;

    // It stays on version 1 with the value of the second tab; its base still holds after the move
    expect((await storedConfig("own1"))?.use_blueprint).toEqual({ path: COPY, input: changed });
    // and the second tab learns where they landed: "Gespeichert, auf Version 1"
    await expect(other.saving).resolves.toEqual({ warnings: [], path: COPY, version: 1 });
  });

  it("a rename in a second tab while the next version is saved is never lost (Fund 99)", async () => {
    const { own, versions, gate, recipe, version2, automationOn, storedConfig, rest } = setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);
    // The second tab renames right after the move read the config of this automation (two-windows.mjs,
    // race 4): EntriesService.update writes "alias" into the config through the gate (Fund 104).
    // The move keeps the version before right after reading; that is the moment.
    const other: { renaming?: Promise<unknown> } = {};
    versions.keepCurrent.mockImplementationOnce(async () => {
      other.renaming = gate.run(entityId, async () => {
        const stored = await storedConfig("own1");
        await rest.post({
          path: HA_REST_PATH.automationConfig + "own1",
          body: { ...stored, alias: "Renamed" },
        });
      });
      await runUntilItWaits(other.renaming);
    });

    await own.update({
      domain: DOMAIN,
      path: MAIN,
      recipe: await version2(),
      stayOn: [entityId],
      allowDrop: [],
      language: "de",
    });
    await other.renaming;

    // It stays on version 1 under its new name
    const stored = await storedConfig("own1");
    expect(stored?.alias).toBe("Renamed");
    expect((stored?.use_blueprint as { path: string }).path).toBe(COPY);
  });

  it("a double click on Rückgängig writes the copy once (finding 19)", async () => {
    const { own, blueprints, recipe, version2, automationOn, removeAutomation } = setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);
    const update = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [entityId],
      language: "en" as const,
      allowDrop: [],
    };
    await own.update({ ...update, recipe: await version2() });
    await removeAutomation();
    await own.delete({ domain: DOMAIN, path: COPY });

    const again = { domain: DOMAIN, path: MAIN, number: 1, language: "en" as const };
    const paths = await Promise.all([own.restoreCopy(again), own.restoreCopy(again)]);

    expect(paths).toEqual([COPY, COPY]);
    const copies = (await blueprints.list()).filter((item) =>
      item.path.startsWith("homeace/hall_light_v"),
    );
    expect(copies.map((item) => item.path)).toEqual([COPY]);
  });

  it("refuses to save when one going along would miss a required value, and saves nothing (review 16.12., 5)", async () => {
    const { own, blueprints, recipe, version2, automationOn, storedPath } = setup();
    await own.create({ recipe: await recipe() });
    // Moved onto the main file in a second tab: the browser that saves does not name it in stayOn
    const entityId = await automationOn(MAIN);
    const before = await blueprints.read({ domain: DOMAIN, path: MAIN });

    await expect(
      own.update({
        domain: DOMAIN,
        path: MAIN,
        recipe: await version2(),
        stayOn: [],
        allowDrop: [],
        language: "de",
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        message: "BLUEPRINT_GOES_ALONG_MISSING",
        params: { entityId, names: "Wait without motion" },
      },
    });
    expect(await storedPath()).toBe(MAIN);
    expect((await blueprints.read({ domain: DOMAIN, path: MAIN })).fileHash).toBe(before.fileHash);
    expect((await own.versions({ domain: DOMAIN, path: MAIN })).versions).toHaveLength(1);
  });

  it("lets one go along that has every value the new version needs", async () => {
    const { own, recipe, automationOn, storedPath } = setup();
    await own.create({ recipe: await recipe() });
    await automationOn(MAIN);
    const next = { ...(await recipe()), description: "Neu" };

    const view = await own.update({
      domain: DOMAIN,
      path: MAIN,
      recipe: next,
      stayOn: [],
      allowDrop: [],
      language: "de",
    });

    expect(await storedPath()).toBe(MAIN);
    expect(view.versions).toHaveLength(2);
  });

  it("refuses foreign automations to stay, copies as main file and paths outside homeace/", async () => {
    const { own, recipe, version2, automationOn } = setup();
    await own.create({ recipe: await recipe() });
    const elsewhere = await automationOn("demo/light_on_motion.yaml", "other1");

    await expect(
      own.update({
        domain: DOMAIN,
        path: MAIN,
        recipe: await version2(),
        stayOn: [elsewhere],
        allowDrop: [],
        language: "en",
      }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_NOT_USED" } });
    await expect(
      own.versions({ domain: DOMAIN, path: "demo/light_on_motion.yaml" }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_PATH_INVALID" } });
  });

  it("keeps a main file changed outside HomeAce as its own version; staying automations keep that", async () => {
    const { own, blueprints, recipe, version2, automationOn, storedPath, changeOutside } = setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);
    await changeOutside();

    const plan = await own.plan({ domain: DOMAIN, path: MAIN, recipe: await version2() });
    expect([plan.outside, plan.next, plan.dropping, plan.current]).toEqual([2, 3, [], 2]);
    // "Was sich ändert" compares with the file as changed outside (R36-1)
    const changed = plan.currentRecipe?.ingredients.find((item) => item.key === "wait");
    expect(changed?.default).toBe(77);

    const update = { domain: DOMAIN, path: MAIN, stayOn: [entityId], language: "en" as const };
    const view = await own.update({ ...update, allowDrop: [], recipe: await version2() });

    const frozen = "homeace/hall_light_v2.yaml";
    expect(view.versions.map((row) => [row.number, row.path, row.users, row.source])).toEqual([
      [1, null, [], undefined],
      [2, frozen, [entityId], "outside"],
      [3, MAIN, [], undefined],
    ]);
    // When it was changed outside is not known, only when HomeAce noticed (Fund 119)
    expect(view.versions.map((row) => row.isTimeUnknown === true)).toEqual([false, true, false]);
    expect(await storedPath()).toBe(frozen);
    const copy = await blueprints.read({ domain: DOMAIN, path: frozen });
    const wait = copy.checked.isOk
      ? copy.checked.recipe.ingredients.find((item) => item.key === "wait")
      : undefined;
    expect(wait?.default).toBe(77);

    // Written by HomeAce itself: no outside version the next time
    const again = await own.plan({ domain: DOMAIN, path: MAIN, recipe: await recipe() });
    expect([again.outside, again.next]).toEqual([null, 4]);
  });

  it("says before saving that a file broken outside HomeAce is overwritten, and saves only then (review 16.12., 16)", async () => {
    const { own, recipe, version2, blueprints, breakOutside } = setup();
    await own.create({ recipe: await recipe() });
    await breakOutside();
    const read = await blueprints.readFile({ domain: DOMAIN, path: MAIN });
    expect(read.view.checked.isOk).toBe(false);

    const ref = { domain: DOMAIN, path: MAIN };
    const plan = await own.plan({ ...ref, recipe: await version2() });
    expect([plan.isUnreadable, plan.outside, plan.next]).toEqual([true, null, 2]);

    const update = { ...ref, stayOn: [], allowDrop: [], language: "en" as const };
    await expect(own.update({ ...update, recipe: await version2() })).rejects.toMatchObject({
      response: { message: "BLUEPRINT_OUTSIDE_UNREADABLE" },
    });
    expect((await own.versions(ref)).versions).toHaveLength(1);

    const view = await own.update({ ...update, allowUnreadable: true, recipe: await version2() });
    expect(view.versions.map((row) => row.number)).toEqual([1, 2]);
    // Written by HomeAce again: nothing to say the next time
    expect((await own.plan({ ...ref, recipe: await recipe() })).isUnreadable).toBe(false);
  });

  it("a save that fails after keeping the outside state keeps it once on the retry (review 16.12., 17)", async () => {
    const { own, recipe, version2, automationOn, changeOutside } = setup();
    await own.create({ recipe: await recipe() });
    const entityId = await automationOn(MAIN);
    await changeOutside();
    const move = jest.spyOn(EditorService.prototype, "moveToBlueprint");
    move.mockRejectedValueOnce(new Error("HA away"));

    const update = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [entityId],
      allowDrop: [],
      language: "en" as const,
    };
    await expect(own.update({ ...update, recipe: await version2() })).rejects.toThrow("HA away");
    const view = await own.update({ ...update, recipe: await version2() });

    expect(view.versions.map((row) => [row.number, row.path, row.source])).toEqual([
      [1, null, undefined],
      [2, "homeace/hall_light_v2.yaml", "outside"],
      [3, MAIN, undefined],
    ]);
  });

  it("asks the file's hash again once, and keeps an unknown one as such (finding 17, counter-review G8)", async () => {
    const { own, recipe, version2, blueprints } = setup();
    await own.create({ recipe: await recipe() });
    const ref = { domain: DOMAIN, path: MAIN };
    const update = { ...ref, stayOn: [], allowDrop: [], language: "en" as const };
    const original = blueprints.readFile.bind(blueprints);
    const save = blueprints.save.bind(blueprints);
    let failing = 0;
    jest.spyOn(blueprints, "readFile").mockImplementation((asked) => {
      if (failing === 0) return original(asked);
      failing -= 1;
      return Promise.reject(new Error("BLUEPRINT_BUSY"));
    });
    const saving = jest.spyOn(blueprints, "save");

    // Busy once: the second ask gets it, the next plan sees HomeAce's own state
    saving.mockImplementationOnce(async (options) => {
      await save(options);
      failing = 1;
    });
    await own.update({ ...update, recipe: await version2() });
    expect((await own.plan({ ...ref, recipe: await recipe() })).outside).toBeNull();

    // Busy twice: the hash is unknown, so the next plan asks (counter-review G8): a change from
    // outside meanwhile is never overwritten without a version
    saving.mockImplementationOnce(async (options) => {
      await save(options);
      failing = 2;
    });
    await own.update({ ...update, recipe: await recipe() });
    const next = await own.plan({ ...ref, recipe: await version2() });
    expect(next.outside).toEqual(expect.any(Number));
    expect(next.isUnreadable).toBe(false);
  });

  it("refuses the whole save when one staying cannot be moved, before anything is written (finding 17)", async () => {
    const { own, editor, recipe, version2, automationOn, storedPath } = setup();
    await own.create({ recipe: await recipe() });
    const first = await automationOn(MAIN, "own1");
    const second = await automationOn(MAIN, "own2");
    const use = editor.getBlueprintUse.bind(editor);
    jest
      .spyOn(editor, "getBlueprintUse")
      .mockImplementation((id) =>
        id === second ? Promise.reject(new Error("FLOW_NOT_EDITABLE")) : use(id),
      );

    const update = {
      domain: DOMAIN,
      path: MAIN,
      stayOn: [first, second],
      allowDrop: [],
      language: "en" as const,
    };
    await expect(own.update({ ...update, recipe: await version2() })).rejects.toThrow(
      "FLOW_NOT_EDITABLE",
    );

    expect(await storedPath("own1")).toBe(MAIN);
    expect(
      (await own.versions({ domain: DOMAIN, path: MAIN })).versions.map((row) => [
        row.number,
        row.path,
      ]),
    ).toEqual([[1, MAIN]]);
  });

  describe("the same save again after its answer got lost (0.17.3)", () => {
    const ref = { domain: DOMAIN, path: MAIN };
    const update = { ...ref, stayOn: [], allowDrop: [], language: "en" as const };
    const numbersOf = (view: { versions: { number: number }[] }) =>
      view.versions.map((row) => row.number);

    it("adds no twin and writes nothing, the answer is the one of the first save", async () => {
      const { own, blueprints, version2, recipe, invalidated } = setup();
      await own.create({ recipe: await recipe() });
      const first = await own.update({
        ...update,
        recipe: await version2(),
        note: " Wait is required ",
      });
      const saving = jest.spyOn(blueprints, "save");
      const refreshes = invalidated();

      const again = await own.update({
        ...update,
        recipe: await version2(),
        note: "Wait is required",
      });

      // The answer says so: version 2 holds it already (0.17.3, Fund 3); else that of the first save
      expect([first.unchanged, again.unchanged]).toEqual([null, 2]);
      expect({ ...again, unchanged: null }).toEqual(first);
      expect(numbersOf(again)).toEqual([1, 2]);
      expect(saving).not.toHaveBeenCalled();
      expect(invalidated()).toBe(refreshes);
      // The plan of the next real change goes on from version 2
      expect((await own.plan({ ...ref, recipe: await recipe() })).next).toBe(3);
    });

    it("the plan says so before the click: no new number, nothing drops out (Fund 3)", async () => {
      const { own, recipe, version2 } = setup();
      await own.create({ recipe: await recipe() });
      await own.update({ ...update, recipe: await version2(), note: "Wait is required" });

      // The note as kept: blanks around it do not count, like on saving
      const same = await own.plan({ ...ref, recipe: await version2(), note: " Wait is required " });
      expect([same.unchanged, same.next, same.outside, same.dropping]).toEqual([2, 2, null, []]);
      expect(same.current).toBe(2);

      const otherNote = await own.plan({ ...ref, recipe: await version2(), note: "Other" });
      expect([otherNote.unchanged, otherNote.next]).toEqual([null, 3]);
      const otherRecipe = await own.plan({
        ...ref,
        recipe: await recipe(),
        note: "Wait is required",
      });
      expect([otherRecipe.unchanged, otherRecipe.next]).toEqual([null, 3]);
    });

    it("a full list keeps its oldest version; a real next version still drops it", async () => {
      const { own, recipe } = setup();
      await own.create({ recipe: await recipe() });
      for (let number = 2; number <= MAX_OWN_VERSIONS; number += 1) {
        await own.update({ ...update, recipe: await recipe(), note: `Change ${number}` });
      }
      const last = { ...update, recipe: await recipe(), note: `Change ${MAX_OWN_VERSIONS}` };
      const plan = await own.plan({ ...ref, recipe: last.recipe, note: last.note });
      expect([plan.unchanged, plan.dropping]).toEqual([MAX_OWN_VERSIONS, []]);

      const again = await own.update(last);

      expect(numbersOf(again)).toHaveLength(MAX_OWN_VERSIONS);
      expect(numbersOf(again)[0]).toBe(1);
      expect(numbersOf(again).at(-1)).toBe(MAX_OWN_VERSIONS);

      const next = await own.update({ ...last, note: "Another change" });
      expect([numbersOf(next)[0], numbersOf(next).at(-1)]).toEqual([2, MAX_OWN_VERSIONS + 1]);
    });

    it("saves a version as before when the note or the recipe differs or someone is to stay", async () => {
      const { own, recipe, version2, automationOn, storedPath } = setup();
      await own.create({ recipe: await recipe(), note: "First" });

      const otherNote = await own.update({ ...update, recipe: await recipe(), note: "Second" });
      expect(numbersOf(otherNote)).toEqual([1, 2]);

      const otherRecipe = await own.update({ ...update, recipe: await version2(), note: "Second" });
      expect(numbersOf(otherRecipe)).toEqual([1, 2, 3]);

      // Someone to stay: the freeze is real work, so it is done as asked
      const entityId = await automationOn(MAIN, "own1", { ...VALUES, wait: 60 });
      const staying = { ...update, stayOn: [entityId], recipe: await version2(), note: "Second" };
      const frozen = await own.update(staying);
      expect(frozen.versions.map((row) => [row.number, row.path])).toEqual([
        [1, null],
        [2, null],
        [3, "homeace/hall_light_v3.yaml"],
        [4, MAIN],
      ]);
      expect(await storedPath()).toBe("homeace/hall_light_v3.yaml");
    });

    it("saves a version when only the order of the variables differs (a later one reads an earlier one)", async () => {
      const { own, blueprints, recipe } = setup();
      const base = await recipe();
      const withVariables = (variables: Record<string, unknown>): Recipe => ({
        ...base,
        flow: { ...base.flow, variables },
      });
      const step = 5;
      const doubled = "{{ step * 2 }}";
      await own.create({ recipe: withVariables({ step, doubled }), note: "First" });
      const swapped = { ...update, recipe: withVariables({ doubled, step }), note: "First" };
      const saving = jest.spyOn(blueprints, "save");

      expect(numbersOf(await own.update(swapped))).toEqual([1, 2]);
      expect(saving).toHaveBeenCalledTimes(1);
      expect(saving.mock.calls[0][0].yaml).toMatch(/doubled:[^]*\n\s+step: 5/);

      // That very order again is the save whose answer got lost: no twin
      expect(numbersOf(await own.update(swapped))).toEqual([1, 2]);
      expect(saving).toHaveBeenCalledTimes(1);
    });

    it("saves as before when the file is not surely as HomeAce wrote it", async () => {
      const { own, blueprints, histories, recipe, changeOutside } = setup();
      await own.create({ recipe: await recipe(), note: "First" });
      const same = { ...update, recipe: await recipe(), note: "First" };

      // Changed outside: its state is kept, then the version asked for is written over it
      await changeOutside();
      expect(
        (await own.plan({ ...ref, recipe: same.recipe, note: same.note })).unchanged,
      ).toBeNull();
      const outside = await own.update(same);
      expect(outside.versions.map((row) => [row.number, row.source])).toEqual([
        [1, undefined],
        [2, "outside"],
        [3, undefined],
      ]);

      // The hash could not be read back after writing: nobody knows what the file holds
      const save = blueprints.save.bind(blueprints);
      jest.spyOn(blueprints, "save").mockImplementationOnce(async (options) => {
        await save(options);
        const busy = new Error("BLUEPRINT_BUSY");
        jest.spyOn(blueprints, "readFile").mockRejectedValueOnce(busy).mockRejectedValueOnce(busy);
      });
      const unknown = await own.update({ ...same, note: "Fourth" });
      expect([numbersOf(unknown), unknown.fileHash]).toEqual([[1, 2, 3, 4], null]);
      expect(numbersOf(await own.update({ ...same, note: "Fourth" })).at(-1)).toBe(6);

      // A history from before 0.17.0 has no hash at all
      await histories.update({
        ...ref,
        change: (stored) => {
          const rest = { ...stored };
          delete rest.fileHash;
          return rest;
        },
      });
      expect(numbersOf(await own.update({ ...same, note: "Fourth" })).at(-1)).toBe(7);
    });
  });

  it("drops the oldest versions only as announced when all together grow too large", async () => {
    const probe = setup();
    const length = JSON.stringify(await probe.recipe()).length;
    const { own, recipe, version2 } = setup(Math.round(length * 2.5));
    await own.create({ recipe: await recipe() });
    const ref = { domain: DOMAIN, path: MAIN };
    const update = { ...ref, stayOn: [], language: "en" as const };
    await own.update({ ...update, allowDrop: [], recipe: await version2() });

    const plan = await own.plan({ ...ref, recipe: await recipe() });
    expect([plan.next, plan.dropping]).toEqual([3, [1]]);
    await expect(
      own.update({ ...update, allowDrop: [], recipe: await recipe() }),
    ).rejects.toMatchObject({
      response: { message: "BLUEPRINT_VERSIONS_DROP_CHANGED", params: { numbers: "1" } },
    });
    const untouched = await own.versions(ref);
    expect([untouched.versions.map((row) => row.number), untouched.isTrimmedForSize]).toEqual([
      [1, 2],
      false,
    ]);

    const view = await own.update({ ...update, allowDrop: plan.dropping, recipe: await recipe() });

    expect([view.versions.map((row) => row.number), view.isTrimmedForSize]).toEqual([[2, 3], true]);
  });

  it("switches a plain automation onto its own blueprint: same flow, name and description stay", async () => {
    const { own, versions, plainAutomation, recipeFrom, storedConfig } = setup();
    const { entityId, config } = await plainAutomation();
    const made = recipeFrom(config);
    const summary = await own.create({ recipe: made.recipe, fromEntityId: entityId });
    const ref = { domain: DOMAIN, path: summary.path };

    const adopted = await own.adoptFlow({
      ...ref,
      entityId,
      values: made.values,
      allowDifferent: false,
    });

    expect(adopted).toEqual({ warnings: [], isSame: true });
    expect(await storedConfig("plain1")).toEqual({
      id: "plain1",
      alias: "Terrace light",
      description: "On when someone comes",
      use_blueprint: { path: summary.path, input: made.values },
    });
    expect(versions.closeOpen).toHaveBeenCalledWith(entityId);
    await expect(
      own.adoptFlow({ ...ref, entityId, values: made.values, allowDifferent: true }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_ALREADY_USED" } });
  });

  it("switches onto a blueprint that runs differently only when confirmed on purpose", async () => {
    const { own, plainAutomation, recipeFrom, storedConfig } = setup();
    const { entityId, config } = await plainAutomation();
    const made = recipeFrom(config);
    const summary = await own.create({ recipe: made.recipe, fromEntityId: entityId });
    const ref = { domain: DOMAIN, path: summary.path };
    const other = { ...made.values, [Object.keys(made.values)[0]]: "binary_sensor.hall_motion" };

    await expect(
      own.adoptFlow({ ...ref, entityId, values: other, allowDifferent: false }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_ADOPT_DIFFERS" } });
    expect((await storedConfig("plain1"))?.use_blueprint).toBeUndefined();

    const adopted = await own.adoptFlow({ ...ref, entityId, values: other, allowDifferent: true });
    expect(adopted.isSame).toBe(false);
  });

  it("refuses to switch onto a blueprint that is not own, or with values missing", async () => {
    const { own, plainAutomation, recipeFrom } = setup();
    const { entityId, config } = await plainAutomation();
    const made = recipeFrom(config);
    const summary = await own.create({ recipe: made.recipe, fromEntityId: entityId });

    await expect(
      own.adoptFlow({
        domain: DOMAIN,
        path: "demo/light_on_motion.yaml",
        entityId,
        values: VALUES,
        allowDifferent: true,
      }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_PATH_INVALID" } });
    await expect(
      own.adoptFlow({
        domain: DOMAIN,
        path: summary.path,
        entityId,
        values: {},
        allowDifferent: true,
      }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_VALUES_MISSING" } });
  });

  it("switches only the automation the blueprint was made from", async () => {
    const { own, plainAutomation, recipeFrom, storedConfig } = setup();
    const { entityId, config } = await plainAutomation();
    const other = await plainAutomation("plain2");
    const made = recipeFrom(config);
    const summary = await own.create({ recipe: made.recipe, fromEntityId: entityId });
    const unbound = await own.create({ recipe: made.recipe });

    await expect(
      own.adoptFlow({
        domain: DOMAIN,
        path: summary.path,
        entityId: other.entityId,
        values: made.values,
        allowDifferent: true,
      }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_ADOPT_NOT_ORIGIN" } });
    // One without its origin on record (made outside HomeAce or before 0.17.0): none may
    await expect(
      own.adoptFlow({
        domain: DOMAIN,
        path: unbound.path,
        entityId,
        values: made.values,
        allowDifferent: true,
      }),
    ).rejects.toMatchObject({ response: { message: "BLUEPRINT_ADOPT_NOT_ORIGIN" } });
    expect((await storedConfig("plain2"))?.use_blueprint).toBeUndefined();
    expect((await storedConfig("plain1"))?.use_blueprint).toBeUndefined();
  });

  it("refuses an origin of another kind than the blueprint", async () => {
    const { own, plainAutomation, recipeFrom } = setup();
    const { config } = await plainAutomation();
    const made = recipeFrom(config);

    await expect(
      own.create({ recipe: made.recipe, fromEntityId: "script.morning" }),
    ).rejects.toMatchObject({ response: { message: "VALIDATION_FAILED" } });
  });

  it("checks the descriptions of own steps in a place again when switching over (review 16.12., 11)", async () => {
    const long = "x".repeat(101);
    const { own, plainAutomation, recipeFrom } = setup();
    const { entityId, config } = await plainAutomation("plain1", long);
    const made = recipeFrom(config);
    const slot = makeSlot(made.recipe, {
      listPath: "actions",
      from: 1,
      count: 1,
      name: "Danach",
      keepSteps: false,
    });
    if (!slot.isOk) throw new Error("no place");
    const summary = await own.create({ recipe: slot.recipe, fromEntityId: entityId });
    const ref = { domain: DOMAIN, path: summary.path };
    const values = (steps: object[]) => ({ ...made.values, [slot.key]: steps });

    // A new description over 100 characters is refused, as in a flow
    await expect(
      own.adoptFlow({
        ...ref,
        entityId,
        values: values([{ delay: { minutes: 2 }, alias: `${long}y` }]),
        allowDifferent: true,
      }),
    ).rejects.toMatchObject({
      response: {
        message: "VALIDATION_FAILED",
        fields: [{ field: `values.${slot.key}.0.alias`, message: "MAX_LENGTH" }],
      },
    });
    // The one the automation already had stays as it is
    await own.adoptFlow({
      ...ref,
      entityId,
      values: values([{ delay: { minutes: 2 }, alias: long }]),
      allowDifferent: true,
    });
  });

  it("checks them again when moving onto a newer version; the stored ones stay", async () => {
    const long = "x".repeat(101);
    const { own, recipe, automationOn } = setup();
    const first = await recipe();
    const slot = makeSlot(first, {
      listPath: "actions",
      from: 0,
      count: 0,
      name: "Danach",
      keepSteps: false,
    });
    if (!slot.isOk) throw new Error("no place");
    await own.create({ recipe: first });
    const entityId = await automationOn(MAIN);
    await own.update({
      domain: DOMAIN,
      path: MAIN,
      recipe: slot.recipe,
      stayOn: [entityId],
      language: "en",
      allowDrop: [],
    });

    await expect(
      own.moveFlow({
        entityId,
        number: 2,
        values: { ...VALUES, [slot.key]: [{ delay: 1, alias: long }] },
      }),
    ).rejects.toMatchObject({
      response: {
        message: "VALIDATION_FAILED",
        fields: [{ field: `values.${slot.key}.0.alias`, message: "MAX_LENGTH" }],
      },
    });
    await own.moveFlow({
      entityId,
      number: 2,
      values: { ...VALUES, [slot.key]: [{ delay: 1, alias: "Kurz" }] },
    });
  });
});

describe("frozen copies found without a history (Fund 118)", () => {
  const copyOf = (number: number) => `homeace/hall_light_v${number}.yaml`;
  const ref = { domain: DOMAIN, path: MAIN };
  const pathInvalid = { response: { message: "BLUEPRINT_PATH_INVALID" } };

  type Setup = ReturnType<typeof setup>;

  /** A blueprint file written past HomeAce's history, as another installation of HomeAce did. */
  async function write(t: Setup, path: string, recipe: Recipe): Promise<void> {
    const checked = await t.checker.check({ recipe });
    if (!checked.isOk) throw new Error(`${path} refused`);
    await t.blueprints.save({ domain: DOMAIN, path, yaml: checked.yaml, allowOverride: true });
  }

  /** What the Preview left in HA's shared folder: the main file and frozen copies, no history here. */
  async function filesOfAnother(
    t: Setup,
    numbers = [6, 7, 8],
    language: CopyLanguage = "de",
  ): Promise<void> {
    const first = await t.recipe();
    await write(t, MAIN, { ...first, description: "Neueste" });
    for (const number of numbers) {
      const recipe = { ...first, description: `Stand ${number}` };
      await write(t, copyOf(number), frozenRecipe({ recipe, number, language }));
    }
  }

  /** A history as 0.17.0 to 0.17.2 began it at the first look at a file. */
  async function begun(t: Setup, path: string, note = ""): Promise<void> {
    const view = await t.blueprints.read({ domain: DOMAIN, path });
    if (!view.checked.isOk) throw new Error(`${path} refused`);
    const { recipe } = view.checked;
    const at = "2026-12-24T22:57:00.000Z";
    await t.histories.update({
      domain: DOMAIN,
      path,
      change: (history): OwnHistory => ({
        ...history,
        versions: [{ number: 1, at, note, recipe }],
      }),
    });
  }

  it("builds the first history from the copies: 6, 7, 8 and the main file as 9 (test 1)", async () => {
    const t = setup();
    await filesOfAnother(t);
    // The list marks it like that before anything is written: one row, the copies under it
    const rows = await t.blueprints.list();
    const marked = withVersionMarks(rows, await t.marks.marks(rows));
    const markOf = (path: string) => marked.find((row) => row.path === path)?.version;
    expect(markOf(MAIN)).toEqual({ number: 9, latest: 9, mainPath: MAIN, name: "Hall light" });
    expect(markOf(copyOf(6))).toEqual({ number: 6, latest: 9, mainPath: MAIN, name: "Hall light" });
    expect(await t.histories.list(DOMAIN)).toEqual([]);

    const view = await t.own.versions(ref);

    expect(view.versions.map((row) => [row.number, row.path, row.note])).toEqual([
      [6, copyOf(6), ""],
      [7, copyOf(7), ""],
      [8, copyOf(8), ""],
      [9, MAIN, ""],
    ]);
    expect(view.isRebuilt).toBe(true);
    // When they were saved is not known to this app (Fund 119)
    expect(view.versions.map((row) => row.isTimeUnknown)).toEqual([true, true, true, true]);
    const six = await t.own.version({ ...ref, number: 6 });
    expect([six.name, six.description]).toEqual(["Hall light", "Stand 6"]);
    expect((await t.histories.list(DOMAIN)).map((item) => item.path)).toEqual([MAIN]);
    const after = withVersionMarks(rows, await t.marks.marks(rows));
    expect(after.map((row) => row.version)).toEqual(marked.map((row) => row.version));

    // An automation on a copy can move forward; the next save goes on at 10, still built
    const entityId = await t.automationOn(copyOf(6));
    expect((await t.own.behind(ref)).map((row) => [row.entityId, row.number])).toEqual([
      [entityId, 6],
    ]);
    const update = { ...ref, stayOn: [], allowDrop: [], language: "de" as const };
    const saved = await t.own.update({ ...update, recipe: await t.version2() });
    expect([saved.versions.at(-1)?.number, saved.isRebuilt]).toEqual([10, true]);
    // A save in this app has its real time; the built ones keep their mark
    expect(saved.versions.map((row) => [row.number, row.isTimeUnknown === true])).toEqual([
      [6, true],
      [7, true],
      [8, true],
      [9, true],
      [10, false],
    ]);
    expect("isTimeUnknown" in (saved.versions.at(-1) ?? {})).toBe(false);
  });

  it("never begins a history for a found copy and refuses to save it as a main file (test 2)", async () => {
    const t = setup();
    await filesOfAnother(t);
    const copy = { domain: DOMAIN, path: copyOf(6) };
    const update = { ...copy, stayOn: [], allowDrop: [], language: "de" as const };

    await expect(t.own.versions(copy)).rejects.toMatchObject(pathInvalid);
    await expect(t.own.version({ ...copy, number: 1 })).rejects.toMatchObject(pathInvalid);
    await expect(t.own.update({ ...update, recipe: await t.recipe() })).rejects.toMatchObject(
      pathInvalid,
    );

    expect(await t.histories.list(DOMAIN)).toEqual([]);
    const view = await t.blueprints.read(copy);
    expect(view.checked.isOk && view.checked.recipe.description).toMatch(/^Version 6 von/);
  });

  it("leaves a blueprint the user named „Hall light v2“ one of its own (test 3)", async () => {
    const t = setup();
    await t.own.create({ recipe: await t.recipe() });
    const named = await t.own.create({ recipe: { ...(await t.recipe()), name: "Hall light v2" } });
    expect(named.path).toBe("homeace/hall_light_v2.yaml");

    const own = await t.own.versions({ domain: DOMAIN, path: named.path });
    const main = await t.own.versions(ref);

    expect([own.versions.length, own.isRebuilt]).toEqual([1, false]);
    expect(main.versions.map((row) => row.number)).toEqual([1]);
    const rows = await t.blueprints.list();
    const marked = withVersionMarks(rows, await t.marks.marks(rows));
    expect(marked.find((row) => row.path === named.path)?.version?.mainPath).toBe(named.path);
  });

  it("finds a copy written in another language; one renamed by hand stays apart (test 4)", async () => {
    const t = setup();
    await filesOfAnother(t, [3], "ru");
    const first = await t.recipe();
    const renamed = frozenRecipe({ recipe: first, number: 4, language: "de" });
    await write(t, copyOf(4), { ...renamed, name: "Hall light alt" });

    const view = await t.own.versions(ref);

    expect(view.versions.map((row) => [row.number, row.path])).toEqual([
      [3, copyOf(3)],
      [4, MAIN],
    ]);
    const apart = await t.own.versions({ domain: DOMAIN, path: copyOf(4) });
    expect(apart.versions.map((row) => row.path)).toEqual([copyOf(4)]);
  });

  it("keeps a history wrongly begun for a copy aside, never one with a note (test 5)", async () => {
    const t = setup();
    await filesOfAnother(t);
    await begun(t, copyOf(6));
    await begun(t, copyOf(7), "Meine Notiz");

    const view = await t.own.versions(ref);

    expect(await t.histories.read({ domain: DOMAIN, path: copyOf(6) })).toBeNull();
    expect(await t.histories.read({ domain: DOMAIN, path: copyOf(7) })).not.toBeNull();
    const memory = t.histories as unknown as { aside: Map<string, OwnHistory> };
    expect([...memory.aside.values()].map((item) => item.path)).toEqual([copyOf(6)]);
    // The one with a note is left as it is; its file is still copy 7 of the blueprint
    expect(view.versions.map((row) => row.number)).toEqual([6, 7, 8, 9]);
    await expect(t.own.versions({ domain: DOMAIN, path: copyOf(7) })).rejects.toMatchObject(
      pathInvalid,
    );
    // Opening the copy itself keeps it aside too and still refuses it
    await begun(t, copyOf(8));
    await expect(t.own.versions({ domain: DOMAIN, path: copyOf(8) })).rejects.toMatchObject(
      pathInvalid,
    );
  });

  it("builds a history begun by itself again, once; a second look changes nothing (test 6)", async () => {
    const t = setup();
    await filesOfAnother(t);
    await begun(t, MAIN);
    await begun(t, copyOf(6));
    await begun(t, copyOf(7));
    await begun(t, copyOf(8));

    const first = await t.own.versions(ref);
    const second = await t.own.versions(ref);

    expect(first.versions.map((row) => row.number)).toEqual([6, 7, 8, 9]);
    expect(second).toEqual(first);
    const memory = t.histories as unknown as { aside: Map<string, OwnHistory> };
    expect([...memory.aside.values()].map((item) => item.path).sort()).toEqual([
      MAIN,
      copyOf(6),
      copyOf(7),
      copyOf(8),
    ]);
    expect((await t.histories.list(DOMAIN)).map((item) => item.path)).toEqual([MAIN]);
  });

  it("deletes the copies found by their files with the main file, refused while one is used", async () => {
    const t = setup();
    await filesOfAnother(t);
    const entityId = await t.automationOn(copyOf(7));

    await expect(t.own.delete(ref)).rejects.toMatchObject({
      response: { message: "BLUEPRINT_IN_USE" },
    });
    expect((await t.blueprints.summaries(DOMAIN)).map((row) => row.path)).toContain(copyOf(7));
    await t.removeAutomation();
    expect(entityId).toBeTruthy();

    await t.own.delete(ref);

    const left = (await t.blueprints.summaries(DOMAIN)).map((row) => row.path);
    expect(left.filter((path) => path.startsWith("homeace/hall_light"))).toEqual([]);
    expect(await t.histories.list(DOMAIN)).toEqual([]);
  });

  it("builds nothing from a copy of the one version a begun history has (Fund 85 left it)", async () => {
    const t = setup();
    await write(t, MAIN, await t.recipe());
    await begun(t, MAIN);
    await write(
      t,
      copyOf(1),
      frozenRecipe({ recipe: await t.recipe(), number: 1, language: "de" }),
    );

    const view = await t.own.versions(ref);

    expect([view.versions.map((row) => row.number), view.isRebuilt]).toEqual([[1], false]);
    const rows = await t.blueprints.list();
    const marked = withVersionMarks(rows, await t.marks.marks(rows));
    expect(marked.find((row) => row.path === MAIN)?.version?.number).toBe(1);
    expect(marked.find((row) => row.path === copyOf(1))?.version).toMatchObject({
      number: 1,
      mainPath: MAIN,
    });
  });

  it("knows no time for version 1 of a file seen first, nor for its later saves only the real one (Fund 119)", async () => {
    const t = setup();
    await write(t, MAIN, await t.recipe());

    const view = await t.own.versions(ref);

    expect(view.versions.map((row) => [row.number, row.isTimeUnknown])).toEqual([[1, true]]);
    const update = { ...ref, stayOn: [], allowDrop: [], language: "de" as const };
    const saved = await t.own.update({ ...update, recipe: await t.version2() });
    expect(saved.versions.map((row) => [row.number, row.isTimeUnknown === true])).toEqual([
      [1, true],
      [2, false],
    ]);
  });

  it("a blueprint made in this app has the real time of its version 1 (Fund 119)", async () => {
    const t = setup();
    await t.own.create({ recipe: await t.recipe(), note: "Erste Fassung" });

    const view = await t.own.versions(ref);

    expect(view.versions.map((row) => row.number)).toEqual([1]);
    expect("isTimeUnknown" in view.versions[0]).toBe(false);
  });

  it("never builds a history with a real save again; the copies only fold under it (test 6)", async () => {
    const t = setup();
    await t.own.create({ recipe: await t.recipe(), note: "Erste Fassung" });
    const first = await t.recipe();
    for (const number of [6, 7]) {
      await write(t, copyOf(number), frozenRecipe({ recipe: first, number, language: "en" }));
    }

    const view = await t.own.versions(ref);

    expect([view.versions.map((row) => row.number), view.isRebuilt]).toEqual([[1], false]);
    const rows = await t.blueprints.list();
    const marked = withVersionMarks(rows, await t.marks.marks(rows));
    expect(marked.find((row) => row.path === copyOf(7))?.version).toMatchObject({
      number: 7,
      latest: 1,
      mainPath: MAIN,
      isForeign: true,
    });
  });

  it("offers no moving on from another app's copy: head, `behind` and the check-up (finding 1)", async () => {
    const t = setup();
    await t.own.create({ recipe: await t.recipe(), note: "Erste Fassung" });
    const update = { ...ref, stayOn: [], allowDrop: [], language: "de" as const };
    await t.own.update({ ...update, recipe: await t.version2() });
    const first = await t.recipe();
    await write(t, copyOf(1), frozenRecipe({ recipe: first, number: 1, language: "en" }));
    const entityId = await t.automationOn(copyOf(1));

    const rows = await t.blueprints.list();
    const marks = await t.marks.marks(rows);
    const mark = withVersionMarks(rows, marks).find((row) => row.path === copyOf(1))?.version;

    expect(mark).toMatchObject({ number: 1, latest: 2, mainPath: MAIN, isForeign: true });
    expect(await t.own.behind(ref)).toEqual([]);
    // The tab "Versionen" names it, read only (finding 4)
    expect((await t.own.versions(ref)).foreignCopies).toEqual([{ number: 1, path: copyOf(1) }]);
    // Even with HA naming the automation as a user of every file, the check-up offers nothing
    const older = await olderVersionsOf(marks, () => Promise.resolve([entityId]));
    expect(older.has(entityId)).toBe(false);
  });

  it("names the copies the built history does not hold: the second of one number (finding 4)", async () => {
    const t = setup();
    await filesOfAnother(t, [6, 7]);
    const first = await t.recipe();
    const again = frozenRecipe({
      recipe: { ...first, description: "Stable 6" },
      number: 6,
      language: "de",
    });
    await write(t, "homeace/hall_light_v6_2.yaml", again);

    const view = await t.own.versions(ref);

    expect(view.versions.map((row) => [row.number, row.path])).toEqual([
      [6, copyOf(6)],
      [7, copyOf(7)],
      [8, MAIN],
    ]);
    expect(view.foreignCopies).toEqual([{ number: 6, path: "homeace/hall_light_v6_2.yaml" }]);
    const built = await t.own.versions({ domain: DOMAIN, path: MAIN });
    expect(built.foreignCopies).toEqual(view.foreignCopies);
  });

  it("after „Versionsgeschichte neu beginnen“ builds on the copies still in HA (finding 3)", async () => {
    const t = setup();
    await t.own.create({ recipe: await t.recipe(), note: "Erste Fassung" });
    const entityId = await t.automationOn(MAIN);
    const update = { ...ref, stayOn: [entityId], allowDrop: [], language: "de" as const };
    await t.own.update({ ...update, recipe: await t.version2(), note: "Warten ist Pflicht" });
    // What the restart leaves: the history is no longer read (kept aside as `.broken-`), the
    // frozen copy and the automation on it stay in HA
    await t.histories.remove(ref);

    const view = await t.own.versions(ref);

    expect(view.versions.map((row) => [row.number, row.path, row.note])).toEqual([
      [1, COPY, ""],
      [2, MAIN, ""],
    ]);
    expect([view.isRebuilt, view.foreignCopies]).toEqual([true, []]);
    expect((await t.own.behind(ref)).map((row) => [row.entityId, row.number])).toEqual([
      [entityId, 1],
    ]);
  });

  it("two first looks at once build one history and keep nothing of it aside", async () => {
    const t = setup();
    await filesOfAnother(t);
    await begun(t, MAIN);

    const [one, two] = await Promise.all([t.own.versions(ref), t.own.versions(ref)]);

    expect(one.versions.map((row) => row.number)).toEqual([6, 7, 8, 9]);
    expect(two).toEqual(one);
    expect((await t.histories.list(DOMAIN)).map((item) => item.path)).toEqual([MAIN]);
    const memory = t.histories as unknown as { aside: Map<string, OwnHistory> };
    const aside = [...memory.aside.values()];
    expect(aside.map((item) => [item.path, item.isRebuilt === true])).toEqual([[MAIN, false]]);
  });

  it("marks a blueprint made here as created: copies found later never build it again", async () => {
    const t = setup();

    await t.own.create({ recipe: await t.recipe() });

    expect((await t.histories.read(ref))?.isCreated).toBe(true);
  });

  it("logs a copy's history with saves of its own; it stays, the copy stays locked (finding 5)", async () => {
    const t = setup();
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    await filesOfAnother(t);
    await begun(t, copyOf(7), "In 0.17.2 gespeichert");

    await t.own.versions(ref);

    expect(await t.histories.read({ domain: DOMAIN, path: copyOf(7) })).not.toBeNull();
    expect(warn).toHaveBeenCalledWith(
      `Version file of automation/${copyOf(7)} kept, not reachable: it has saves of its own, but the file is a frozen copy of ${MAIN} (version 7)`,
    );
    await expect(t.own.versions({ domain: DOMAIN, path: copyOf(7) })).rejects.toMatchObject(
      pathInvalid,
    );
  });

  it("does not log an untouched history at a copy's path as one with saves of its own", async () => {
    const t = setup();
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    await filesOfAnother(t);
    // Untouched, but its recipe lacks the copy's marks, so it is not kept aside either
    const recipe = await t.recipe();
    await t.histories.update({
      domain: DOMAIN,
      path: copyOf(7),
      change: (history): OwnHistory => ({
        ...history,
        versions: [{ number: 1, at: "2026-12-24T22:57:00.000Z", note: "", recipe }],
      }),
    });

    await t.own.versions(ref);

    expect(await t.histories.read({ domain: DOMAIN, path: copyOf(7) })).not.toBeNull();
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining("has saves of its own"));
  });
});
