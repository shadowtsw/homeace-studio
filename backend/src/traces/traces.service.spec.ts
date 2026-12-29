import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { EditorService } from "../editor/editor.service";
import type { EditorRepository } from "../editor/repositories/editor.repository";
import { HaEditorRepository } from "../editor/repositories/ha-editor.repository";
import { HaCommandError } from "../ha/ha-command.error";
import type { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import { HiddenTextsService } from "../hidden-texts/hidden-texts.service";
import { TracesService } from "./traces.service";
import type { VersionsService } from "src/versions/versions.service";

/** Versions are not under test here; saving must work without them. */
const noVersions = {
  recordSaved: () => Promise.resolve(true),
  keepCurrent: () => Promise.resolve(true),
  writeAsOwn: ({ write }: { write: () => Promise<void> }) => write(),
  closeOpen: () => Promise.resolve(),
  recordRename: () => Promise.resolve(),
  prepareDelete: () => Promise.resolve(null),
  markDeleted: () => Promise.resolve(),
} as unknown as VersionsService;

/** Runs of the demo home, through the real editor repository. */
function setup(versions: VersionsService = noVersions) {
  const fake = new FakeHa(createDemoHome(Date.parse("2026-11-21T20:00:00Z")));
  const ha = new DemoHaConnectionService(fake);

  const editor = new HaEditorRepository(ha, new DemoHaRestService(fake));

  return new TracesService(
    ha,
    editor,
    new EditorService(editor, noVersions),
    versions,
    new HiddenTextsService(ha),
  );
}

describe("TracesService", () => {
  it("lists the runs of an automation, newest first, with what started them", async () => {
    const history = await setup().forEntity("automation.terrace_light_on_motion");

    expect(history.storedTraces).toBe(5);
    expect(history.runs.map((run) => run.result)).toEqual([
      "running",
      "cancelled",
      "finished",
      "conditionsFailed",
    ]);
    expect(history.runs[0]?.finishedAt).toBeNull();
    expect(history.runs[2]?.start).toEqual({
      triggerIndex: 0,
      entityId: "binary_sensor.terrace_motion",
      from: "off",
      to: "on",
      description: "state of binary_sensor.terrace_motion",
      by: "trigger",
    });
  });

  it("keeps the steps in time order with HA's results and errors", async () => {
    const history = await setup().forEntity("automation.solar_surplus_to_wallbox");
    const failed = history.runs[0];

    expect(failed?.result).toBe("error");
    expect(failed?.error).toBe("Entity switch.wallbox is unavailable");
    expect(failed?.steps.map((step) => step.path)).toEqual([
      "trigger/0",
      "condition/0",
      "condition/0/entity_id/0",
      "action/0",
    ]);
    expect(failed?.steps.at(-1)?.error).toBe("Entity switch.wallbox is unavailable");
  });

  it("finds script runs by the script key and knows a user started them", async () => {
    const history = await setup().forEntity("script.terrace_evening_mood");

    expect(history.runs).toHaveLength(1);
    expect(history.runs[0]?.start.by).toBe("user");
    // Only what the page reads: HA also says `done: true` here
    expect(history.runs[0]?.steps[2]?.result).toEqual({ delay: 2 });
  });

  it("has no runs for other kinds or flows HA kept none of", async () => {
    const service = setup();

    expect((await service.forEntity("input_boolean.guest_mode")).runs).toEqual([]);
    expect((await service.forEntity("automation.washing_machine_done")).runs).toEqual([]);
  });

  // Fund 110, seen on HA 2026.12.3: HA does not hand out the config of a flow disabled in HA, and
  // the tab broke with 500. HA still has the runs it made before (checked there as well).
  describe("of a flow HA does not hand out", () => {
    const summary = {
      run_id: "r1",
      state: "stopped",
      script_execution: "finished",
      timestamp: { start: "2026-12-22T10:00:00+00:00", finish: "2026-12-22T10:00:01+00:00" },
      trigger: "event 'x'",
    };
    const serviceWith = (disabledBy: string | null, isInFile = true) => {
      const editor = {
        loadConfig: jest.fn().mockRejectedValue(new HaCommandError("not_found", "Not found")),
        loadRegistryEntries: jest.fn().mockResolvedValue({
          "automation.off": {
            entity_id: "automation.off",
            unique_id: "k1",
            disabled_by: disabledBy,
          },
        }),
        loadStorageKey: jest.fn(({ config }: { config: { id: string } }) => config.id),
        loadStoredConfig: jest
          .fn()
          .mockResolvedValue(
            isInFile ? { id: "k1", alias: "Off", trace: { stored_traces: 12 } } : null,
          ),
      } as unknown as EditorRepository;
      const call = jest.fn(({ type }: { type: string }) =>
        type === HA_COMMAND.traceList
          ? Promise.resolve([summary])
          : Promise.reject(new HaCommandError("not_found", "The trace could not be found")),
      );
      const ha = { call } as unknown as HaConnectionService;
      const service = new TracesService(
        ha,
        editor,
        new EditorService(editor, noVersions),
        noVersions,
        new HiddenTextsService(ha),
      );
      return { service, call };
    };

    it("lists the runs HA still has of one disabled in HA, with what its file says", async () => {
      const { service, call } = serviceWith("user");
      const history = await service.forEntity("automation.off");

      expect(history).toMatchObject({ entityId: "automation.off", storedTraces: 12 });
      expect(history.runs.map((run) => run.runId)).toEqual(["r1"]);
      // Only the summary (trace/get failed): no config of the run, so it cannot say
      expect(history.runs[0]?.configAtRun).toBe("unknown");
      expect(call).toHaveBeenCalledWith({
        type: HA_COMMAND.traceList,
        payload: { domain: "automation", item_id: "k1" },
      });
    });

    // Fund 116, measured on HA 2026.12.3: the tab said "gibt es nicht mehr" (404 FLOW_GONE)
    it("lists the runs of one disabled in HA that no file HA hands out has (a package)", async () => {
      const { service, call } = serviceWith("user", false);
      const history = await service.forEntity("automation.off");

      expect(history.runs.map((run) => run.runId)).toEqual(["r1"]);
      expect(call).toHaveBeenCalledWith({
        type: HA_COMMAND.traceList,
        payload: { domain: "automation", item_id: "k1" },
      });
    });

    it("is gone (404, FLOW_GONE) and no server error when it is not disabled", async () => {
      await expect(serviceWith(null).service.forEntity("automation.off")).rejects.toMatchObject({
        status: 404,
        response: { message: "FLOW_GONE", params: { entityId: "automation.off" } },
      });
    });
  });

  it("lets HA keep more runs by writing trace.stored_traces into the config", async () => {
    const recordSaved = jest.fn(() => Promise.resolve());
    const service = setup({ ...noVersions, recordSaved } as unknown as VersionsService);

    await expect(
      service.keepRuns({ entityId: "automation.terrace_light_on_motion", count: 20 }),
    ).resolves.toEqual({
      storedTraces: 20,
    });
    expect((await service.forEntity("automation.terrace_light_on_motion")).storedTraces).toBe(20);
    // HomeAce's own change: a HomeAce version, never one "from outside HomeAce"
    expect(recordSaved).toHaveBeenCalledWith({ entityId: "automation.terrace_light_on_motion" });
  });
  describe("whether a run ran the flow as it is now (0.17.3, old runs)", () => {
    const entityId = "automation.terrace_light_on_motion";

    /** The demo home with its repository, to change a flow the way a save does. */
    function setupWithEditor() {
      const fake = new FakeHa(createDemoHome(Date.parse("2026-11-21T20:00:00Z")));
      const ha = new DemoHaConnectionService(fake);
      const editor = new HaEditorRepository(ha, new DemoHaRestService(fake));
      const service = new TracesService(
        ha,
        editor,
        new EditorService(editor, noVersions),
        noVersions,
        new HiddenTextsService(ha),
      );
      return { service, editor };
    }

    it("says each run ran today's flow while nothing changed", async () => {
      const history = await setup().forEntity(entityId);

      expect(history.runs.map((run) => run.configAtRun)).toEqual([
        "current",
        "current",
        "current",
        "current",
      ]);
    });

    it("says the runs are older once a step came in between", async () => {
      const { service, editor } = setupWithEditor();
      const config = await editor.loadConfig({ kind: "automation", entityId });
      const actions: unknown[] = Array.isArray(config.actions) ? config.actions : [];
      await editor.saveConfig({
        kind: "automation",
        key: String(config.id),
        config: { ...config, actions: [{ action: "notify.notify" }, ...actions] },
      });

      const history = await service.forEntity(entityId);

      expect(new Set(history.runs.map((run) => run.configAtRun))).toEqual(new Set(["older"]));
    });

    it("names the config it compared with, the one the flow tab reads", async () => {
      const { service, editor } = setupWithEditor();
      const flow = await new EditorService(editor, noVersions).getFlow(entityId);

      const history = await service.forEntity(entityId);

      expect(history.todaysConfig).toEqual(flow.config);
      expect((await service.forEntity("input_boolean.guest_mode")).todaysConfig).toBeNull();
    });

    it('keeps them on today\'s flow after "Die letzten 20 merken": it moves no step', async () => {
      const service = setup();
      await service.keepRuns({ entityId, count: 20 });

      const history = await service.forEntity(entityId);

      expect(new Set(history.runs.map((run) => run.configAtRun))).toEqual(new Set(["current"]));
    });
  });
});
