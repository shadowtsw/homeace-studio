import { CategoriesService } from "../categories/categories.service";
import { HaCategoriesRepository } from "../categories/repositories/ha-categories.repository";
import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { MemoryOverlayRepository } from "../demo/memory-overlay.repository";
import { EditorService } from "../editor/editor.service";
import { FlowsService } from "../editor/flows.service";
import { HaEditorRepository } from "../editor/repositories/ha-editor.repository";
import { EntriesService } from "../entries/entries.service";
import { flowSetUpStub } from "../editor/flow-set-up.stub";
import { nameInFileStub } from "../entries/names/name-in-file.stub";
import { FlowWriteGate } from "../editor/flow-write-gate";
import { HaEntriesRepository } from "../entries/repositories/ha-entries.repository";
import { FlowRunsService } from "../entries/runs/flow-runs.service";
import { HaFlowRunRepository } from "../entries/runs/ha-flow-run.repository";
import { GroupHelpersService } from "../helpers/groups/group-helpers.service";
import { HaGroupsRepository } from "../helpers/groups/ha-groups.repository";
import { HaTemplateHelpersRepository } from "../helpers/templates/ha-template-helpers.repository";
import { TemplateHelpersService } from "../helpers/templates/template-helpers.service";
import { HelpersService } from "../helpers/helpers.service";
import { HaHelpersRepository } from "../helpers/repositories/ha-helpers.repository";
import { HaSwitchAsRepository } from "../helpers/switch-as/ha-switch-as.repository";
import { SwitchAsService } from "../helpers/switch-as/switch-as.service";
import { HaSceneRepository } from "../scenes/repositories/ha-scene.repository";
import { SceneCreateService } from "../scenes/scene-create.service";
import { ScenesService } from "../scenes/scenes.service";
import { DuplicateService } from "./duplicate.service";
import type { VersionsService } from "src/versions/versions.service";

/** Versions are not under test here; saving must work without them. */
const noVersions = {
  recordSaved: () => Promise.resolve(),
  recordRename: () => Promise.resolve(),
  prepareDelete: () => Promise.resolve(null),
  markDeleted: () => Promise.resolve(),
} as unknown as VersionsService;

/** Duplicates in the demo home, through the real services. */
function setup() {
  const fake = new FakeHa(createDemoHome());
  const ha = new DemoHaConnectionService(fake);
  const overlay = new MemoryOverlayRepository({});
  const categories = new CategoriesService(new HaCategoriesRepository(ha), overlay);
  const repository = new HaEntriesRepository(ha);
  const entries = new EntriesService(
    repository,
    overlay,
    categories,
    new FlowRunsService(new HaFlowRunRepository(ha)),
    nameInFileStub(),
    new FlowWriteGate(),
    flowSetUpStub(),
  );
  const editor = new HaEditorRepository(ha, new DemoHaRestService(fake));
  const editorService = new EditorService(editor, noVersions);
  const flows = new FlowsService(
    editor,
    editorService,
    categories,
    overlay,
    () => Promise.resolve(),
    () => 1_700_000_000_000,
    noVersions,
  );

  const noWait = () => Promise.resolve();
  const groupHelpers = new GroupHelpersService(
    new HaGroupsRepository(ha, new DemoHaRestService(fake)),
    categories,
    overlay,
    noWait,
  );
  const templateHelpers = new TemplateHelpersService(
    new HaTemplateHelpersRepository(ha, new DemoHaRestService(fake)),
    categories,
    overlay,
    noWait,
  );
  const helpers = new HelpersService(
    new HaHelpersRepository(ha),
    categories,
    overlay,
    noWait,
    groupHelpers,
    new SwitchAsService(
      new HaSwitchAsRepository(ha, new DemoHaRestService(fake)),
      categories,
      overlay,
      noWait,
    ),
    templateHelpers,
  );
  const sceneRepository = new HaSceneRepository(ha, new DemoHaRestService(fake));
  const scenes = new ScenesService(sceneRepository, noVersions, categories, overlay);
  const sceneCreate = new SceneCreateService(
    sceneRepository,
    categories,
    noWait,
    () => 1_700_000_000_000,
  );
  const service = new DuplicateService(
    flows,
    editorService,
    entries,
    helpers,
    editor,
    scenes,
    sceneCreate,
  );

  return {
    service,
    entries,
    repository,
    editor,
    flows,
    helpers,
    groupHelpers,
    fake,
    sceneRepository,
  };
}

describe("DuplicateService", () => {
  it("copies an automation with folder, labels and area, switched off", async () => {
    const { service, entries, editor } = setup();

    const { entityId } = await service.duplicate({
      entityId: "automation.terrace_light_on_motion",
      name: "Terrace light on motion (Kopie)",
    });

    const all = await entries.findAll();
    const original = all.find((entry) => entry.entityId === "automation.terrace_light_on_motion");
    const copy = all.find((entry) => entry.entityId === entityId);
    expect(copy).toMatchObject({
      name: "Terrace light on motion (Kopie)",
      categoryPath: original?.categoryPath,
      labels: original?.labels,
      area: original?.area,
      state: "off",
    });

    const config = await editor.loadConfig({ kind: "automation", entityId });
    const source = await editor.loadConfig({
      kind: "automation",
      entityId: "automation.terrace_light_on_motion",
    });
    expect(config.triggers).toEqual(source.triggers);
    expect(config.id).not.toBe(source.id);
  });

  // Every load asks HA for the whole entity registry and every state; it was up to four per copy
  it.each([
    "automation.terrace_light_on_motion",
    "script.terrace_evening_mood",
    "scene.terrace_barbecue",
    "input_number.terrace_brightness",
    "light.outdoor_lights",
  ])("loads the list of entries only once to copy %s", async (entityId) => {
    const { service, repository } = setup();
    const load = jest.spyOn(repository, "findList");

    await service.duplicate({ entityId, name: "Once" });

    expect(load).toHaveBeenCalledTimes(1);
  });

  it("copies a script under a new key", async () => {
    const { service, editor } = setup();

    const { entityId } = await service.duplicate({
      entityId: "script.terrace_evening_mood",
      name: "Evening mood 2",
    });

    expect(entityId).not.toBe("script.terrace_evening_mood");
    const config = await editor.loadConfig({ kind: "script", entityId });
    expect(config.alias).toBe("Evening mood 2");
    expect(Array.isArray(config.sequence)).toBe(true);
  });

  // Fund 38: HA hands the name a deleted entity was given to the next entity with the same key. A
  // script's key and a stored helper's id come from the name, so "… (Kopie)" of one entry gets the same one.
  it("names a copy of a renamed copy after it, even when HA remembers that key (Fund 38)", async () => {
    const { service, entries, flows } = setup();
    const rename = (entityId: string, name: string) =>
      entries.update({ entityId, changes: { name } });

    // Like the owner's "Licht-Hell": a copy of "Terrace evening mood", renamed
    const bright = await service.duplicate({
      entityId: "script.terrace_evening_mood",
      name: "Terrace evening mood (Kopie)",
    });
    await rename(bright.entityId, "Terrace bright");
    // Before: a copy of it, renamed like the original, then deleted
    const earlier = await service.duplicate({
      entityId: bright.entityId,
      name: "Terrace bright (Kopie)",
    });
    await rename(earlier.entityId, "Terrace evening mood");
    await flows.delete(earlier.entityId);

    const copy = await service.duplicate({
      entityId: bright.entityId,
      name: "Terrace bright (Kopie)",
    });

    expect(copy.entityId).toBe(earlier.entityId);
    const all = await entries.findAll();
    expect(all.find((entry) => entry.entityId === copy.entityId)?.name).toBe(
      "Terrace bright (Kopie)",
    );
    expect(all.filter((entry) => entry.name === "Terrace evening mood")).toHaveLength(1);
  });

  it("names a helper copy after its own name, even when HA remembers that id (Fund 38)", async () => {
    const { service, entries, helpers } = setup();
    const copyName = "Terrace brightness at night (Kopie)";
    const first = await service.duplicate({
      entityId: "input_number.terrace_brightness",
      name: copyName,
    });
    await entries.update({ entityId: first.entityId, changes: { name: "Terrace dim" } });
    await helpers.delete(first.entityId);

    const again = await service.duplicate({
      entityId: "input_number.terrace_brightness",
      name: copyName,
    });

    expect(again.entityId).toBe(first.entityId);
    const all = await entries.findAll();
    expect(all.find((entry) => entry.entityId === again.entityId)?.name).toBe(copyName);
  });

  it("copies a storage helper with its settings, folder, labels and area", async () => {
    const { service, entries, helpers } = setup();

    const { entityId } = await service.duplicate({
      entityId: "input_number.terrace_brightness",
      name: "Terrace brightness late",
    });

    const all = await entries.findAll();
    const original = all.find((entry) => entry.entityId === "input_number.terrace_brightness");
    const copy = all.find((entry) => entry.entityId === entityId);
    expect(entityId).toBe("input_number.terrace_brightness_late");
    expect(copy).toMatchObject({
      name: "Terrace brightness late",
      categoryPath: original?.categoryPath,
      labels: original?.labels,
      area: original?.area,
    });
    await expect(helpers.settings(entityId)).resolves.toEqual(
      await helpers.settings("input_number.terrace_brightness"),
    );
  });

  it("copies a group helper with its settings, folder, labels and area", async () => {
    const { service, entries, groupHelpers } = setup();

    const copy = await service.duplicate({
      entityId: "light.outdoor_lights",
      name: "Outdoor lights 2",
    });

    expect(copy).toEqual({ entityId: "light.outdoor_lights_2", leftOutMembers: 0 });
    const all = await entries.findAll();
    const original = all.find((entry) => entry.entityId === "light.outdoor_lights");
    expect(all.find((entry) => entry.entityId === copy.entityId)).toMatchObject({
      name: "Outdoor lights 2",
      categoryPath: original?.categoryPath,
      labels: original?.labels,
    });
    await expect(groupHelpers.settings(copy.entityId)).resolves.toEqual(
      await groupHelpers.settings("light.outdoor_lights"),
    );
  });

  it("does not take a plain light for a group", async () => {
    const { service } = setup();

    await expect(
      service.duplicate({ entityId: "light.terrace", name: "Terrace 2" }),
    ).rejects.toMatchObject({ response: { message: "FLOW_UNSUPPORTED" } });
  });

  it("copies a scene from scenes.yaml with its devices, folder, labels and area", async () => {
    const { service, entries, fake } = setup();

    const { entityId } = await service.duplicate({
      entityId: "scene.terrace_barbecue",
      name: "Terrace barbecue (Kopie)",
    });

    expect(entityId).not.toBe("scene.terrace_barbecue");
    const all = await entries.findAll();
    const original = all.find((entry) => entry.entityId === "scene.terrace_barbecue");
    const copy = all.find((entry) => entry.entityId === entityId);
    expect(copy).toMatchObject({
      name: "Terrace barbecue (Kopie)",
      categoryPath: "House/Terrace",
      labels: original?.labels,
      area: original?.area,
    });
    expect(copy?.labels.length).toBeGreaterThan(0);
    expect(copy?.area).not.toBeNull();

    // A fresh config: new id and name, the same devices and values, nothing else of the original
    const source = fake.restGet("config/scene/config/1723912200457") as Record<string, unknown>;
    const config = fake.restGet("config/scene/config/1700000000000") as Record<string, unknown>;
    expect(config).toEqual({
      id: "1700000000000",
      name: "Terrace barbecue (Kopie)",
      entities: source.entities,
      metadata: source.metadata,
    });
    // The original stays as it was
    expect(source).toMatchObject({ id: "1723912200457", name: "Terrace barbecue" });
  });

  it("refuses a scene that is not in scenes.yaml and writes nothing", async () => {
    const { service, sceneRepository } = setup();
    jest.spyOn(sceneRepository, "loadConfig").mockResolvedValue(null);
    const saveConfig = jest.spyOn(sceneRepository, "saveConfig");

    await expect(
      service.duplicate({ entityId: "scene.terrace_barbecue", name: "Copy" }),
    ).rejects.toMatchObject({ response: { message: "SCENE_NOT_EDITABLE" } });
    expect(saveConfig).not.toHaveBeenCalled();
  });
});
