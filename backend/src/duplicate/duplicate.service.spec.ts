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
import { HaEntriesRepository } from "../entries/repositories/ha-entries.repository";
import { GroupHelpersService } from "../helpers/groups/group-helpers.service";
import { HaGroupsRepository } from "../helpers/groups/ha-groups.repository";
import { HaTemplateHelpersRepository } from "../helpers/templates/ha-template-helpers.repository";
import { TemplateHelpersService } from "../helpers/templates/template-helpers.service";
import { HelpersService } from "../helpers/helpers.service";
import { HaHelpersRepository } from "../helpers/repositories/ha-helpers.repository";
import { HaSwitchAsRepository } from "../helpers/switch-as/ha-switch-as.repository";
import { SwitchAsService } from "../helpers/switch-as/switch-as.service";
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
  const entries = new EntriesService(new HaEntriesRepository(ha), overlay, categories);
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
  const service = new DuplicateService(flows, editorService, entries, helpers, editor);

  return { service, entries, editor, helpers, groupHelpers };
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
});
