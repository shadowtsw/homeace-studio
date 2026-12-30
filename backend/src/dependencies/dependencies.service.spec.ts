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
import { DependenciesService } from "./dependencies.service";

const GROUP: DemoEntity = {
  entityId: "light.outside",
  name: "Outside",
  state: "on",
  platform: "group",
  configEntryId: "demo_group_outside",
  attributes: { entity_id: ["light.terrace", "light.old_lamp"] },
};

/** Dependencies in the demo home, through the real services; `extra` are entities added to it. */
function setupWith(extra: DemoEntity[] = []) {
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
  const snapshots = new HomeSnapshotService(
    entries,
    ha,
    editor,
    () => 0,
    new LiveService(ha),
    nameInFileStub(),
    new DisabledFlowFiles(editor, ha),
  );
  const formulas = new TemplateFormulasService(
    new HaTemplateHelpersRepository(ha, new DemoHaRestService(fake)),
  );

  return {
    service: new DependenciesService(snapshots, new GroupsService(ha), formulas),
    snapshots,
    ha,
    editor,
  };
}

const setup = () => setupWith().service;

describe("DependenciesService", () => {
  it("lists what an automation uses, with roles and who else uses it", async () => {
    const result = await setup().forEntity("automation.terrace_light_on_motion");
    const byId = Object.fromEntries(result.uses.map((use) => [use.entityId, use]));

    expect(byId["binary_sensor.terrace_motion"]?.roles).toEqual(["trigger"]);
    expect(byId["light.terrace"]?.roles).toEqual(["condition", "action"]);
    expect(byId["light.terrace"]?.exists).toBe(true);
    expect(byId["light.terrace"]?.alsoUsedBy.map((user) => user.entityId)).toEqual(
      expect.arrayContaining(["script.terrace_evening_mood", "scene.terrace_barbecue"]),
    );
    expect(result.usedBy).toEqual([]);
  });

  it("shows who uses a helper, also through a template", async () => {
    const result = await setup().forEntity("input_number.terrace_brightness");

    expect(result.uses).toEqual([]);
    expect(result.usedBy).toEqual([
      { entityId: "script.terrace_evening_mood", name: "Terrace evening mood", roles: ["value"] },
    ]);
  });

  it("marks entities that no longer exist", async () => {
    const result = await setup().forEntity("automation.hallway_light_at_night");
    const gone = result.uses.filter((use) => !use.exists).map((use) => use.entityId);

    expect(gone.sort()).toEqual(["binary_sensor.hallway_motion", "light.hallway_ceiling_old"]);
  });

  it("knows the group an entity is in, and what a group holds", async () => {
    const { service } = setupWith([GROUP]);

    const ofMember = await service.forEntity("light.terrace");
    const ofGroup = await service.forEntity("light.outside");

    expect(ofMember.usedBy).toContainEqual({
      entityId: "light.outside",
      name: "Outside",
      roles: ["member"],
    });
    expect(ofGroup.uses.map(({ entityId, roles, exists }) => [entityId, roles, exists])).toEqual([
      ["light.terrace", ["member"], true],
      ["light.old_lamp", ["member"], false],
    ]);
    expect(ofGroup.uses[0]?.alsoUsedBy.map((user) => user.entityId)).toContain(
      "automation.terrace_light_on_motion",
    );
  });

  it("asks HA about a group that shows no members right now", async () => {
    const { service, ha } = setupWith([{ ...GROUP, state: "unavailable", attributes: {} }]);
    const call = ha.call.bind(ha);
    jest
      .spyOn(ha, "call")
      .mockImplementation((options: { type: string }) =>
        options.type === HA_COMMAND.searchRelated
          ? Promise.resolve({ group: ["light.outside"] })
          : call(options),
      );

    const { usedBy } = await service.forEntity("light.terrace");

    expect(usedBy.find((user) => user.entityId === "light.outside")).toEqual({
      entityId: "light.outside",
      name: "Outside",
      roles: ["member"],
    });
  });

  it("leaves the group helpers out of the index of the area view and the sorting tool", async () => {
    const { service, snapshots } = setupWith([GROUP]);

    const index = service.indexOf(await snapshots.get());

    expect(index.has("light.outside")).toBe(false);
    expect(index.has("scene.terrace_barbecue")).toBe(true);
  });

  // Fund 111, seen on HA 2026.12.3: a helper used by a disabled flow said "Wird benutzt von 0"
  describe("with a flow disabled in HA", () => {
    const SCRIPT = "script.terrace_evening_mood";
    const HELPER = "input_number.terrace_brightness";

    async function setupDisabled() {
      const setup = setupWith();
      await setup.ha.call({
        type: HA_COMMAND.entityRegistryUpdate,
        payload: { entity_id: SCRIPT, disabled_by: "user" },
      });
      // The fake HA never sets up a disabled flow and so does not hand it out, like the real one
      return setup;
    }

    it("still names it among the users of what it uses", async () => {
      const { service } = await setupDisabled();
      const result = await service.forEntity(HELPER);

      expect(result.usedBy.map((user) => [user.entityId, user.roles])).toContainEqual([
        SCRIPT,
        ["value"],
      ]);
    });

    it("still lists what it uses itself", async () => {
      const { service } = await setupDisabled();
      const result = await service.forEntity(SCRIPT);

      expect(result.uses.map((use) => use.entityId)).toContain(HELPER);
    });

    it("keeps it out of the index of the area view and the sorting tool, as before", async () => {
      const { service, snapshots } = await setupDisabled();

      expect(service.indexOf(await snapshots.get()).has(SCRIPT)).toBe(false);
    });
  });

  // Fund 116, measured on HA 2026.12.3: an automation from a package that is disabled in HA was
  // missing among the users without a word; HomeAce cannot read it, and now says that
  it("names the disabled flows it could not read, whatever entity is asked about", async () => {
    const pack: DemoEntity = {
      entityId: "automation.s154_pack",
      name: "S154 Pack",
      state: "unavailable",
      platform: "automation",
      uniqueId: "s154_pack",
      isDisabled: true,
    };
    const { service } = setupWith([pack]);

    const unread = [{ entityId: pack.entityId, name: pack.name }];
    expect((await service.forEntity("input_number.terrace_brightness")).unread).toEqual(unread);
    expect((await service.forEntity(pack.entityId)).unread).toEqual([]);
    expect((await setup().forEntity("input_number.terrace_brightness")).unread).toEqual([]);
  });

  // 0.18, Fund 201: the owner's helper said "Wird nirgends benutzt", with "Löschen" beside it
  describe("with a template helper", () => {
    it("names it among the users of what its formula reads", async () => {
      const { service } = setupWith([PV_LIMIT, PV_NOTICE]);
      const { usedBy, unread } = await service.forEntity(PV_LIMIT.entityId);

      expect(usedBy).toEqual([
        { entityId: PV_NOTICE.entityId, name: PV_NOTICE.name, roles: ["value"] },
      ]);
      expect(unread).toEqual([]);
    });

    it("lists what it uses itself, its actions with what they do", async () => {
      const { service } = setupWith([PV_LIMIT, PV_NOTICE]);
      const usesOf = async (entityId: string) =>
        (await service.forEntity(entityId)).uses.map((use) => [use.entityId, use.roles]);

      expect(await usesOf(PV_NOTICE.entityId)).toEqual([
        ["sensor.solar_power", ["value"]],
        [PV_LIMIT.entityId, ["value"]],
      ]);
      expect(await usesOf("switch.wallbox_charging")).toEqual([
        ["switch.wallbox", ["action", "value"]],
      ]);
    });

    it("says it could not read one HA does not hand out, and drops nothing in silence", async () => {
      const setup = setupWith([PV_LIMIT, PV_NOTICE]);
      jest
        .spyOn(DemoHaRestService.prototype, "post")
        .mockImplementation(() => Promise.reject(new Error("HA is busy")));

      const { usedBy, unread } = await setup.service.forEntity(PV_LIMIT.entityId);
      jest.restoreAllMocks();

      expect(usedBy).toEqual([]);
      expect(unread).toContainEqual({
        entityId: PV_NOTICE.entityId,
        name: PV_NOTICE.name,
        isFailed: true,
      });
    });

    it("keeps it out of the index of the area view and the sorting tool", async () => {
      const { service, snapshots } = setupWith([PV_LIMIT, PV_NOTICE]);

      expect(service.indexOf(await snapshots.get()).has(PV_NOTICE.entityId)).toBe(false);
    });
  });

  it("knows which scripts call another one", async () => {
    const result = await setup().forEntity("script.all_off");

    expect(result.usedBy.map((user) => [user.entityId, user.roles])).toContainEqual([
      "script.good_night",
      ["call"],
    ]);
  });
});
