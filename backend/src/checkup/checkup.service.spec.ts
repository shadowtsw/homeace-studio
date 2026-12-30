import { FlowCheckService } from "../blueprints/flow-check.service";
import { BlueprintsService } from "../blueprints/blueprints.service";
import type { BlueprintCheckerService } from "../blueprints/check/blueprint-checker.service";
import { OwnVersionMarksService, type VersionMark } from "../blueprints/own/own-version-marks";
import { HaBlueprintRepository } from "../blueprints/repositories/ha-blueprint.repository";
import { MemoryOwnHistoryRepository } from "../blueprints/repositories/memory-own-history.repository";
import { BlueprintStandStillService } from "../blueprints/stand-still.service";
import { CategoriesService } from "../categories/categories.service";
import { HaCategoriesRepository } from "../categories/repositories/ha-categories.repository";
import { createDemoHome, type DemoEntity } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { MemoryOverlayRepository } from "../demo/memory-overlay.repository";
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
import { HaTemplateHelpersRepository } from "../helpers/templates/ha-template-helpers.repository";
import { TemplateFormulasService } from "../helpers/templates/template-formulas.service";
import { PV_LIMIT, PV_NOTICE } from "../helpers/templates/template-user.stub";
import { LiveService } from "../live/live.service";
import { HomeSnapshotService } from "../snapshot/home-snapshot.service";
import { CheckupService, olderVersionsOf } from "./checkup.service";
import { NamesInFilesService } from "./names-in-files.service";

/** The check-up over the demo home, through the real services; `extra` are entities added to it. */
function setup(extra: DemoEntity[] = []) {
  const home = createDemoHome();
  const fake = new FakeHa({ ...home, entities: [...home.entities, ...extra] });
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
  let time = Date.parse("2026-11-20T12:00:00Z");
  const snapshots = new HomeSnapshotService(
    entries,
    ha,
    editor,
    () => time,
    new LiveService(ha),
    nameInFileStub(),
    new DisabledFlowFiles(editor, ha),
  );
  const marks = new OwnVersionMarksService(new MemoryOwnHistoryRepository());
  // Only who uses a blueprint file is read here; the checker is never asked
  const blueprints = new BlueprintsService(
    new HaBlueprintRepository(ha),
    {} as BlueprintCheckerService,
  );
  const standStill = new BlueprintStandStillService(
    snapshots,
    new HaBlueprintRepository(ha),
    editor,
    blueprints,
    new FlowCheckService(new HaBlueprintRepository(ha)),
  );
  const service = new CheckupService(
    snapshots,
    overlay,
    new GroupsService(ha),
    standStill,
    marks,
    blueprints,
    new NamesInFilesService(nameInFileStub()),
    new TemplateFormulasService(new HaTemplateHelpersRepository(ha, new DemoHaRestService(fake))),
  );

  return { service, ha, advance: (ms: number) => (time += ms) };
}

describe("CheckupService", () => {
  // 0.17.3, Session 154: the card said "unbenutzt" while the tab "Abhängigkeiten" named the user
  it("does not call a helper unused that an automation disabled in HA uses", async () => {
    const helper = (entityId: string): DemoEntity => ({
      entityId,
      name: entityId,
      state: "off",
      platform: "input_boolean",
    });
    const { service } = setup([
      helper("input_boolean.s154_season"),
      helper("input_boolean.s154_nobody"),
      {
        entityId: "automation.s154_season",
        name: "Season",
        state: "unavailable",
        platform: "automation",
        uniqueId: "1765000000154",
        isDisabled: true,
        config: {
          id: "1765000000154",
          alias: "Season",
          triggers: [{ trigger: "state", entity_id: "input_boolean.s154_season" }],
          actions: [],
        },
      },
    ]);

    const { findings } = await service.overview();
    const unused = findings
      .filter((finding) => finding.kind === "unused")
      .map((finding) => finding.entityId);

    expect(unused).toContain("input_boolean.s154_nobody");
    expect(unused).not.toContain("input_boolean.s154_season");
  });

  // 0.18, Fund 201: the banner offered "Löschen" for a helper a template helper reads
  describe("with a template helper that reads a number helper", () => {
    const unusedIn = (findings: { kind: string; entityId: string }[]) =>
      findings.filter(({ kind }) => kind === "unused").map(({ entityId }) => entityId);
    const nobodys: DemoEntity = { ...PV_LIMIT, entityId: "input_number.nobodys", name: "Nobody's" };

    it("does not call the number helper unused, but still one nothing reads", async () => {
      const { service } = setup([PV_LIMIT, PV_NOTICE, nobodys]);
      const { findings, unread } = await service.overview();

      expect(unusedIn(findings)).toContain(nobodys.entityId);
      expect(unusedIn(findings)).not.toContain(PV_LIMIT.entityId);
      expect(unread).toEqual([]);
    });

    it("names the template helper when HA does not hand its formula out", async () => {
      const { service } = setup([PV_LIMIT, PV_NOTICE]);
      jest
        .spyOn(DemoHaRestService.prototype, "post")
        .mockImplementation(() => Promise.reject(new Error("HA is busy")));
      const { unread } = await service.overview();
      jest.restoreAllMocks();

      expect(unread).toContainEqual({
        entityId: PV_NOTICE.entityId,
        name: PV_NOTICE.name,
        isFailed: true,
      });
    });
  });

  it("names a blueprint flow that stands still, and why", async () => {
    const { service } = setup([
      {
        entityId: "automation.dryer_done",
        name: "Dryer done",
        state: "unavailable",
        platform: "automation",
        uniqueId: "1765000000001",
        config: {
          id: "1765000000001",
          alias: "Dryer done",
          use_blueprint: { path: "community/appliance_done.yaml", input: {} },
        },
      },
    ]);

    const { findings } = await service.overview();
    const found = findings.filter((finding) => finding.entityId === "automation.dryer_done");

    expect(found.map((finding) => finding.kind)).toEqual(["standStill"]);
    expect(found[0].blueprint).toEqual({
      name: "appliance_done",
      path: "community/appliance_done.yaml",
      reason: "missing",
    });
  });

  it("finds what the demo home has wrong", async () => {
    const { service } = setup();

    const { findings } = await service.overview();
    const keys = findings.map((finding) => finding.key);

    expect(keys).toEqual(
      expect.arrayContaining([
        "gone:automation.hallway_light_at_night",
        "unavailable:automation.washing_machine_done",
        "unused:input_number.office_target_temperature",
        "stale:automation.preheat_bathroom",
        "stale:automation.old_light_switch_test",
      ]),
    );
    expect(keys).not.toContain("unused:input_boolean.guest_mode");
    expect(keys).not.toContain("stale:automation.terrace_light_on_motion");

    const gone = findings.find((finding) => finding.kind === "gone");
    expect(gone?.refs.map((ref) => ref.entityId).sort()).toEqual([
      "binary_sensor.hallway_motion",
      "light.hallway_ceiling_old",
    ]);
  });

  describe("a helper that is only in a group helper", () => {
    const HELPER = "input_number.office_target_temperature";
    const GROUP: DemoEntity = {
      entityId: "sensor.sum",
      name: "Sum",
      state: "21",
      platform: "group",
      configEntryId: "demo_group_sum",
      attributes: { entity_id: [HELPER] },
    };
    const unusedIn = async (service: CheckupService) =>
      (await service.overview()).findings
        .map((finding) => finding.key)
        .includes(`unused:${HELPER}`);

    it("is not called unused", async () => {
      const { service } = setup([GROUP]);

      expect(await unusedIn(service)).toBe(false);
    });

    it("is not called unused either while the group shows no members; HA is asked once", async () => {
      const { service, ha } = setup([{ ...GROUP, state: "unavailable", attributes: {} }]);
      const call = ha.call.bind(ha);
      const asked: (string | undefined)[] = [];
      jest
        .spyOn(ha, "call")
        .mockImplementation((options: { type: string; payload?: { item_id?: string } }) => {
          if (options.type !== HA_COMMAND.searchRelated) return call(options);
          asked.push(options.payload?.item_id);
          return Promise.resolve(
            options.payload?.item_id === HELPER ? { group: ["sensor.sum"] } : {},
          );
        });

      expect(await unusedIn(service)).toBe(false);
      expect(asked).toContain(HELPER);

      const askedBefore = asked.length;
      await service.overview();
      expect(asked).toHaveLength(askedBefore);
    });
  });

  // Fund 3 of the counter-review of Session 154: the card said "unbenutzt" without a word about
  // the disabled flows HomeAce cannot read, while the tab "Abhängigkeiten" named them
  it("names the disabled flows it could not read, for the card of unused helpers", async () => {
    const pack: DemoEntity = {
      entityId: "automation.s163_pack",
      name: "S163 Pack",
      state: "unavailable",
      platform: "automation",
      uniqueId: "s163_pack",
      isDisabled: true,
    };

    expect((await setup([pack]).service.overview()).unread).toEqual([
      { entityId: pack.entityId, name: pack.name },
    ]);
    expect((await setup().service.overview()).unread).toEqual([]);
  });

  it("hides ignored findings and shows them again on request", async () => {
    const { service } = setup();
    const key = "unused:input_number.office_target_temperature";

    await service.ignore(key);
    const hidden = await service.overview();
    expect(hidden.findings.map((finding) => finding.key)).not.toContain(key);
    expect(hidden.ignoredCount).toBe(1);

    await service.restoreIgnored();
    expect((await service.overview()).findings.map((finding) => finding.key)).toContain(key);
  });
});

describe("olderVersionsOf", () => {
  const mark = (number: number): VersionMark => ({
    number,
    latest: 3,
    mainPath: "homeace/bad.yaml",
    name: "Bad",
  });

  it("names who runs on a frozen copy, from HA's users of that file", async () => {
    const asked: string[] = [];
    const older = await olderVersionsOf(
      {
        automation: new Map([
          ["homeace/bad.yaml", mark(3)],
          ["homeace/bad_v2.yaml", mark(2)],
        ]),
        script: new Map(),
      },
      ({ path }) => {
        asked.push(path);
        return Promise.resolve(path === "homeace/bad_v2.yaml" ? ["automation.bad_oben"] : []);
      },
    );

    expect(asked).toEqual(["homeace/bad_v2.yaml"]);
    expect([...older]).toEqual([
      ["automation.bad_oben", { name: "Bad", path: "homeace/bad.yaml", number: 2, latest: 3 }],
    ]);
  });

  it("leaves another app's copy out (Fund 118): nothing here moves it on", async () => {
    const asked: string[] = [];
    const older = await olderVersionsOf(
      {
        automation: new Map([["homeace/bad_v2.yaml", { ...mark(2), isForeign: true as const }]]),
        script: new Map(),
      },
      ({ path }) => {
        asked.push(path);
        return Promise.resolve(["automation.preview"]);
      },
    );

    expect(asked).toEqual([]);
    expect(older.size).toBe(0);
  });

  it("leaves a copy out whose users cannot be read", async () => {
    const older = await olderVersionsOf(
      { automation: new Map([["homeace/bad_v1.yaml", mark(1)]]), script: new Map() },
      () => Promise.reject(new Error("HA away")),
    );

    expect(older.size).toBe(0);
  });
});
