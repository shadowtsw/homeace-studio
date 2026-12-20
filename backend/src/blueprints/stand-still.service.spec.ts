import type { EditorRepository } from "../editor/repositories/editor.repository";
import type { HomeSnapshot, HomeSnapshotService } from "../snapshot/home-snapshot.service";
import type { BlueprintRepository } from "./repositories/blueprint.repository";
import type { BlueprintsService } from "./blueprints.service";
import type { FlowCheckService } from "./flow-check.service";
import { BlueprintStandStillService } from "./stand-still.service";

type StateLike = { entity_id: string; state: string };

function snapshotOf(states: StateLike[]): HomeSnapshot {
  return {
    states,
    registry: states.map((state) => ({
      entity_id: state.entity_id,
      unique_id: `key_${state.entity_id}`,
    })),
  } as unknown as HomeSnapshot;
}

function setup(first: HomeSnapshot) {
  const snapshots = { get: jest.fn().mockResolvedValue(first) };
  const blueprints = {
    list: jest.fn().mockResolvedValue({ "x/fine.yaml": { metadata: { name: "Fine" } } }),
  };
  const editor = {
    loadStoredConfig: jest.fn().mockResolvedValue({ use_blueprint: { path: "x/gone.yaml" } }),
  };
  const files = { read: jest.fn().mockRejectedValue(new Error("not asked")) };
  const checks = { refusalOf: jest.fn().mockResolvedValue(null) };
  const service = new BlueprintStandStillService(
    snapshots as unknown as HomeSnapshotService,
    blueprints as unknown as BlueprintRepository,
    editor as unknown as EditorRepository,
    files as unknown as BlueprintsService,
    checks as unknown as FlowCheckService,
  );
  return { snapshots, blueprints, editor, files, checks, service };
}

describe("BlueprintStandStillService", () => {
  it("looks at unavailable automations and scripts only", async () => {
    const { editor, blueprints, service } = setup(
      snapshotOf([
        { entity_id: "automation.fine", state: "on" },
        { entity_id: "light.kitchen", state: "unavailable" },
      ]),
    );

    await expect(service.find()).resolves.toEqual([]);

    expect(editor.loadStoredConfig).not.toHaveBeenCalled();
    expect(blueprints.list).not.toHaveBeenCalled();
  });

  it("names why an unavailable blueprint flow stands still", async () => {
    const { editor, service } = setup(
      snapshotOf([{ entity_id: "automation.washer", state: "unavailable" }]),
    );

    await expect(service.find()).resolves.toEqual([
      {
        entityId: "automation.washer",
        domain: "automation",
        path: "x/gone.yaml",
        blueprintName: "gone",
        reason: "missing",
      },
    ]);
    expect(editor.loadStoredConfig).toHaveBeenCalledWith({
      kind: "automation",
      key: "key_automation.washer",
    });
  });

  it("leaves out a flow without a stored blueprint and one whose config cannot be read", async () => {
    const { editor, service } = setup(
      snapshotOf([
        { entity_id: "automation.plain", state: "unavailable" },
        { entity_id: "script.broken_read", state: "unavailable" },
      ]),
    );
    editor.loadStoredConfig
      .mockResolvedValueOnce({ alias: "no blueprint" })
      .mockRejectedValueOnce(new Error("no file"));

    await expect(service.find()).resolves.toEqual([]);
  });

  it("leaves out a flow without a unique ID (YAML): there is no stored config to read", async () => {
    const snapshot = snapshotOf([{ entity_id: "automation.yaml", state: "unavailable" }]);
    snapshot.registry = [];
    const { editor, service } = setup(snapshot);

    await expect(service.find()).resolves.toEqual([]);
    expect(editor.loadStoredConfig).not.toHaveBeenCalled();
  });

  describe("one read per snapshot", () => {
    const states = [{ entity_id: "automation.washer", state: "unavailable" }];

    it("gives the same answer for the same snapshot without reading again", async () => {
      const { editor, service } = setup(snapshotOf(states));

      const first = await service.find();
      const second = await service.find();

      expect(second).toBe(first);
      expect(editor.loadStoredConfig).toHaveBeenCalledTimes(1);
    });

    it("reads again for a new snapshot", async () => {
      const { snapshots, editor, service } = setup(snapshotOf(states));

      await service.find();
      snapshots.get.mockResolvedValue(snapshotOf(states));
      await service.find();

      expect(editor.loadStoredConfig).toHaveBeenCalledTimes(2);
    });

    it("does not keep a failed read: the next call tries again", async () => {
      const { blueprints, service } = setup(snapshotOf(states));
      blueprints.list.mockRejectedValueOnce(new Error("HA is down"));

      await expect(service.find()).rejects.toThrow("HA is down");
      await expect(service.find()).resolves.toHaveLength(1);
    });
  });
});
