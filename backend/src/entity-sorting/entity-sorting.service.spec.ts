import { Logger, NotFoundException } from "@nestjs/common";

import { CategoriesService } from "../categories/categories.service";
import { HaCategoriesRepository } from "../categories/repositories/ha-categories.repository";
import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { MemoryOverlayRepository } from "../demo/memory-overlay.repository";
import { SameEntriesService } from "../common/api/same-entries.service";
import { DependenciesService } from "../dependencies/dependencies.service";
import { DisabledFlowFiles } from "../editor/disabled-flow-files";
import { HaEditorRepository } from "../editor/repositories/ha-editor.repository";
import { EntriesService } from "../entries/entries.service";
import { flowSetUpStub } from "../editor/flow-set-up.stub";
import { nameInFileStub } from "../entries/names/name-in-file.stub";
import { FlowWriteGate } from "../editor/flow-write-gate";
import { HaEntriesRepository } from "../entries/repositories/ha-entries.repository";
import { FlowRunsService } from "../entries/runs/flow-runs.service";
import { HaFlowRunRepository } from "../entries/runs/ha-flow-run.repository";
import { GroupsService } from "../groups/groups.service";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaEntityRegistryEntry } from "../ha/ha.types";
import { LiveService } from "../live/live.service";
import type { TemplateFormulasService } from "../helpers/templates/template-formulas.service";
import { HomeSnapshotService } from "../snapshot/home-snapshot.service";
import { ENTITY_MOVE_STATUS } from "./entity-sorting.model";
import { EntitySortingService } from "./entity-sorting.service";
import { HaSortingSourcesRepository } from "./repositories/ha-sorting-sources.repository";

/** Nobody asks: a template helper must not sort anything by what its formula reads. */
const noFormulas = {} as TemplateFormulasService;

/** The tool over the demo home, through the real services. */
function setup() {
  const fake = new FakeHa(createDemoHome());
  const ha = new DemoHaConnectionService(fake);
  const overlay = new MemoryOverlayRepository({});
  const categories = new CategoriesService(new HaCategoriesRepository(ha), overlay);
  const entries = new EntriesService(
    new HaEntriesRepository(ha),
    overlay,
    categories,
    new FlowRunsService(new HaFlowRunRepository(ha)),
    nameInFileStub(),
    new FlowWriteGate(),
    flowSetUpStub(),
  );
  const editor = new HaEditorRepository(ha, new DemoHaRestService(fake));
  // Each read gets a new moment, so the snapshot never comes from the cache.
  let time = Date.parse("2026-11-26T12:00:00Z");
  const snapshots = new HomeSnapshotService(
    entries,
    ha,
    editor,
    () => (time += 60_000),
    new LiveService(ha),
    nameInFileStub(),
    new DisabledFlowFiles(editor, ha),
  );
  const service = new EntitySortingService(
    snapshots,
    new DependenciesService(snapshots, new GroupsService(ha), noFormulas),
    categories,
    new HaSortingSourcesRepository(ha),
    overlay,
    new SameEntriesService(ha),
  );
  const registry = () => ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList });
  /** HA's own ID of whoever has the entity ID right now. */
  const ownIdOf = async (entityId: string) =>
    (await registry()).find((entry) => entry.entity_id === entityId)?.id;
  const rename = (from: string, to: string) =>
    ha.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: from, new_entity_id: to },
    });

  return { service, overlay, categories, ownIdOf, rename };
}

describe("EntitySortingService", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("lists plain entities with what the tool needs, and the flows that use them", async () => {
    const { service } = setup();

    const context = await service.context();
    const byId = new Map(context.entities.map((entity) => [entity.entityId, entity]));
    const voltage = byId.get("sensor.kitchen_motion_sensor_voltage");

    expect(byId.has("automation.kitchen_light_on_motion")).toBe(false);
    expect(voltage).toMatchObject({
      isDisabled: true,
      entityCategory: "diagnostic",
      areaId: "kitchen",
    });
    expect(byId.get("sensor.old_meter")).toMatchObject({ isInRegistry: false });
    expect(byId.get("light.terrace")?.categoryPath).toBe("House/Terrace");
    expect(context.integrations.fritz).toBe("AVM FRITZ!Box Tools");
    expect(context.entries.find((entry) => entry.name === "Cooking mode")?.kind).toBe("automation");
    expect(context.devices.find((device) => device.name === "Kitchen fridge")).toMatchObject({
      areaId: null,
      manufacturer: "Shelly",
    });
    expect(context.areas.find((area) => area.areaId === "kitchen")?.floorId).toBe("ground_floor");
    const cooking = context.flows.find((flow) => flow.name === "Cooking mode");
    expect(cooking?.categoryPath).toBe("House/Kitchen/Cooking");
    expect(cooking?.uses).toContainEqual({ entityId: "switch.coffee_machine", roles: ["action"] });
    expect(context.folders).toEqual(expect.arrayContaining(["House/Kitchen/Lights", "Climate"]));
    expect(context.folderKinds["House/Terrace"]).toEqual(
      expect.arrayContaining(["automation", "entity"]),
    );
  });

  it("applies a run in batches and undoes all of it", async () => {
    const { service } = setup();

    await service.applyMoves({
      runId: "run-1",
      moves: [
        { entityId: "light.kitchen_ceiling_light", categoryPath: "House/Kitchen" },
        { entityId: "switch.coffee_machine", categoryPath: "House/Kitchen" },
      ],
    });
    const second = await service.applyMoves({
      runId: "run-1",
      moves: [{ entityId: "sensor.old_meter", categoryPath: "House/Kitchen" }],
    });

    expect(second).toEqual([
      { entityId: "sensor.old_meter", status: ENTITY_MOVE_STATUS.notInRegistry, from: null },
    ]);
    const afterApply = await service.context();
    expect(afterApply.memory.lastRun?.moves.map((move) => move.entityId)).toEqual([
      "light.kitchen_ceiling_light",
      "switch.coffee_machine",
    ]);
    expect(
      afterApply.entities.find((e) => e.entityId === "switch.coffee_machine")?.categoryPath,
    ).toBe("House/Kitchen");

    await service.undo({
      runId: "run-1",
      entityIds: ["light.kitchen_ceiling_light", "switch.coffee_machine"],
    });

    const afterUndo = await service.context();
    expect(afterUndo.memory.lastRun).toBeNull();
    expect(
      afterUndo.entities.find((e) => e.entityId === "switch.coffee_machine")?.categoryPath,
    ).toBeNull();
    expect(afterUndo.folders).not.toContain("House/Kitchen");
  });

  it("leaves an entity alone on undo when its folder changed since the run", async () => {
    const { service } = setup();

    await service.applyMoves({
      runId: "run-1",
      moves: [{ entityId: "switch.coffee_machine", categoryPath: "Kitchen" }],
    });
    await service.applyMoves({
      runId: "run-2",
      moves: [{ entityId: "switch.coffee_machine", categoryPath: "Coffee" }],
    });

    await expect(
      service.undo({ runId: "run-1", entityIds: ["switch.coffee_machine"] }),
    ).rejects.toBeInstanceOf(NotFoundException);
    const results = await service.undo({ runId: "run-2", entityIds: ["switch.coffee_machine"] });

    expect(results[0]?.status).toBe(ENTITY_MOVE_STATUS.moved);
    expect(results[0]?.from).toBe("Coffee");
  });

  it("keeps rules, turned-down folders and kept-out bundles, but never lets them drop the last run", async () => {
    const { service } = setup();
    await service.applyMoves({
      runId: "run-1",
      moves: [{ entityId: "switch.coffee_machine", categoryPath: "Kitchen" }],
    });

    await service.saveMemory({
      rules: [{ conditions: [{ type: "label", value: "lights" }], target: "Lights/{area}" }],
      rejected: [{ bundleKey: "entity:sensor.open_windows", paths: ["Security"] }],
      ignored: ["entity:sun.sun"],
      areaParent: "",
    });

    const { memory } = await service.context();
    expect(memory.rules).toHaveLength(1);
    expect(memory.ignored).toEqual(["entity:sun.sun"]);
    expect(memory.areaParent).toBe("");
    expect(memory.lastRun?.runId).toBe("run-1");
  });

  describe("an entity ID that another entity has by now (Fund 137)", () => {
    const COFFEE = "switch.coffee_machine";
    const LIGHT = "light.kitchen_ceiling_light";

    it("tells the page which entity it lists, and moves only that one", async () => {
      const { service, ownIdOf } = setup();
      const listed = (await service.context()).entities.find((e) => e.entityId === COFFEE);
      expect(listed?.registryId).toBe(await ownIdOf(COFFEE));

      const results = await service.applyMoves({
        runId: "run-1",
        moves: [
          { entityId: COFFEE, registryId: "whoever had it before", categoryPath: "Kitchen" },
          { entityId: LIGHT, registryId: await ownIdOf(LIGHT), categoryPath: "Kitchen" },
        ],
      });

      expect(results.map(({ entityId, status }) => [entityId, status])).toEqual([
        [COFFEE, ENTITY_MOVE_STATUS.notInRegistry],
        [LIGHT, ENTITY_MOVE_STATUS.moved],
      ]);
      const after = await service.context();
      expect(after.entities.find((e) => e.entityId === COFFEE)?.categoryPath).toBeNull();
      expect(after.memory.lastRun?.moves.map(({ entityId }) => entityId)).toEqual([LIGHT]);
    });

    it("undoes nothing at the one that has the entity ID by now", async () => {
      const { service, categories, ownIdOf, rename } = setup();
      await service.applyMoves({
        runId: "run-1",
        moves: [{ entityId: COFFEE, registryId: await ownIdOf(COFFEE), categoryPath: "Kitchen" }],
      });
      // In HA: the coffee machine gets a new ID, a fan its old one and by hand the same folder
      await rename(COFFEE, "switch.espresso");
      const other = (await service.context()).entities.find(
        (e) =>
          e.isInRegistry && e.entityId.startsWith("switch.") && e.entityId !== "switch.espresso",
      );
      await rename(other?.entityId ?? "", COFFEE);
      await categories.moveEntity({ entityId: COFFEE, targetPath: "Kitchen" });

      const results = await service.undo({ runId: "run-1", entityIds: [COFFEE] });

      expect(results.map(({ status }) => status)).toEqual([ENTITY_MOVE_STATUS.notInRegistry]);
      const now = (await service.context()).entities.find((e) => e.entityId === COFFEE);
      expect(now?.categoryPath).toBe("Kitchen");
    });

    it("still undoes a run kept before 0.18, which knows no own IDs", async () => {
      const { service, overlay } = setup();
      await service.applyMoves({
        runId: "run-1",
        moves: [{ entityId: COFFEE, categoryPath: "Kitchen" }],
      });
      expect((await overlay.read()).entitySorting?.lastRun?.moves[0]).toEqual({
        entityId: COFFEE,
        from: null,
        to: "Kitchen",
      });

      const results = await service.undo({ runId: "run-1", entityIds: [COFFEE] });

      expect(results.map(({ status }) => status)).toEqual([ENTITY_MOVE_STATUS.moved]);
    });
  });
});
