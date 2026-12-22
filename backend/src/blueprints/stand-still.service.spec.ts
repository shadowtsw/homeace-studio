import type { EditorRepository } from "../editor/repositories/editor.repository";
import type { HomeSnapshot, HomeSnapshotService } from "../snapshot/home-snapshot.service";
import type { BlueprintRepository } from "./repositories/blueprint.repository";
import type { BlueprintsService } from "./blueprints.service";
import type { FlowCheckService } from "./flow-check.service";
import { BlueprintStandStillService } from "./stand-still.service";

type StateLike = { entity_id: string; state: string };

function snapshotOf(states: StateLike[], configs = new Map<string, unknown>()): HomeSnapshot {
  return {
    states,
    configs,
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

  describe("on, but never starting (0.17.3, Fund 80)", () => {
    const LIMIT = {
      key: "limit",
      name: "Grenze",
      bridges: [{ variable: "limit", isTriggerVariable: true }],
    };
    const recipe = { name: "Heizung", ingredients: [LIMIT], flow: {} };
    const filled = (limit: unknown) => ({ trigger_variables: { limit }, triggers: [] });

    it("names an automation whose trigger reads a helper the automation gives that value", async () => {
      const configs = new Map<string, unknown>([
        ["automation.heat", filled("{{ states('input_number.limit') | float }}")],
        ["automation.fixed", filled(21)],
        ["automation.plain", { triggers: [] }],
      ]);
      const states = ["heat", "fixed", "plain"].map((name) => ({
        entity_id: `automation.${name}`,
        state: "on",
      }));
      const { editor, files, service } = setup(snapshotOf(states, configs));
      editor.loadStoredConfig.mockResolvedValue({ use_blueprint: { path: "x/heat.yaml" } });
      files.read.mockResolvedValue({ checked: { isOk: true, recipe } });

      await expect(service.find()).resolves.toEqual([
        {
          entityId: "automation.heat",
          domain: "automation",
          path: "x/heat.yaml",
          blueprintName: "Heizung",
          reason: "fixedOnly",
          detail: "Grenze",
        },
      ]);
      // Only the one whose trigger variables use a helper is read any further
      expect(editor.loadStoredConfig).toHaveBeenCalledTimes(1);
    });

    it("says nothing when the blueprint cannot be read", async () => {
      const configs = new Map<string, unknown>([["automation.heat", filled("{{ states.x.y }}")]]);
      const { service } = setup(
        snapshotOf([{ entity_id: "automation.heat", state: "on" }], configs),
      );

      await expect(service.find()).resolves.toEqual([]);
    });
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

    // Fund 85 b: HA never sets up a disabled flow and does not name it as a user of its file
    it("reads the flows disabled in HA that run on a blueprint, on or off alike, once per snapshot", async () => {
      const snapshot = {
        ...snapshotOf([]),
        registry: [
          { entity_id: "automation.off", unique_id: "k1", disabled_by: "user" },
          { entity_id: "automation.on", unique_id: "k2", disabled_by: null },
          { entity_id: "script.plain_off", unique_id: "k3", disabled_by: "user" },
          { entity_id: "light.off", unique_id: "k4", disabled_by: "user" },
          { entity_id: "automation.yaml_only", unique_id: "", disabled_by: "user" },
        ],
      } as unknown as HomeSnapshot;
      const { editor, service } = setup(snapshot);
      editor.loadStoredConfig.mockImplementation(({ key }: { key: string }) =>
        Promise.resolve(key === "k3" ? { sequence: [] } : { use_blueprint: { path: "x/a.yaml" } }),
      );

      const disabled = await service.disabled();

      expect(disabled).toEqual([
        { entityId: "automation.off", domain: "automation", path: "x/a.yaml", reason: "disabled" },
      ]);
      expect(editor.loadStoredConfig).toHaveBeenCalledTimes(2);
      expect(editor.loadStoredConfig).toHaveBeenCalledWith({ kind: "automation", key: "k1" });
      expect(editor.loadStoredConfig).toHaveBeenCalledWith({ kind: "script", key: "k3" });
      expect(await service.disabled()).toBe(disabled);
      // Never among what stands still (the check-up), only among the users of a file
      await expect(service.find()).resolves.toEqual([]);
      await expect(service.uncounted()).resolves.toEqual(disabled);
    });

    it("does not keep a failed read: the next call tries again", async () => {
      const { blueprints, service } = setup(snapshotOf(states));
      blueprints.list.mockRejectedValueOnce(new Error("HA is down"));

      await expect(service.find()).rejects.toThrow("HA is down");
      await expect(service.find()).resolves.toHaveLength(1);
    });
  });
});
