import { CategoriesService } from "../categories/categories.service";
import { HaCategoriesRepository } from "../categories/repositories/ha-categories.repository";
import { createDemoHome, type DemoEntity } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { MemoryOverlayRepository } from "../demo/memory-overlay.repository";
import { DisabledFlowFiles } from "../editor/disabled-flow-files";
import { EditorService } from "../editor/editor.service";
import { HaEditorRepository } from "../editor/repositories/ha-editor.repository";
import { EntriesService } from "../entries/entries.service";
import { flowSetUpStub } from "../editor/flow-set-up.stub";
import { nameInFileStub } from "../entries/names/name-in-file.stub";
import { FlowWriteGate } from "../editor/flow-write-gate";
import { HaEntriesRepository } from "../entries/repositories/ha-entries.repository";
import { FlowRunsService } from "../entries/runs/flow-runs.service";
import { HaFlowRunRepository } from "../entries/runs/ha-flow-run.repository";
import { GroupsService } from "../groups/groups.service";
import { GroupHelpersService } from "../helpers/groups/group-helpers.service";
import { HaGroupsRepository } from "../helpers/groups/ha-groups.repository";
import { LiveService } from "../live/live.service";
import { HaTemplateHelpersRepository } from "../helpers/templates/ha-template-helpers.repository";
import { TemplateFormulasService } from "../helpers/templates/template-formulas.service";
import { HomeSnapshotService } from "../snapshot/home-snapshot.service";
import { EntityReferences } from "./entity-references";
import { FlowReferenceWriter } from "./flow-reference-writer";
import { RenameService } from "./rename.service";
import type { VersionsService } from "src/versions/versions.service";

/** Versions are not under test here; saving must work without them. */
export const noVersions = {
  recordSaved: () => Promise.resolve(),
  keepCurrent: () => Promise.resolve(true),
  writeAsOwn: ({ write }: { write: () => Promise<void> }) => write(),
  closeOpen: () => Promise.resolve(),
  recordRename: () => Promise.resolve(),
  prepareDelete: () => Promise.resolve(null),
  markDeleted: () => Promise.resolve(),
} as unknown as VersionsService;

/** No group helper HomeAce Studio writes. */
const noGroupHelpers = {
  isGroupHelper: () => Promise.resolve(false),
} as unknown as GroupHelpersService;

/** Renames in the demo home, through the real services; `extra` are entities added to it. */
export function setupRename(
  versions: VersionsService = noVersions,
  extra: DemoEntity[] = [],
  /** "demo": the real service on the demo's group dialogs. */
  groupHelpers: GroupHelpersService | "demo" = noGroupHelpers,
) {
  const home = createDemoHome();
  const fake = new FakeHa({ ...home, entities: [...home.entities, ...extra] });
  const ha = new DemoHaConnectionService(fake);
  const overlay = new MemoryOverlayRepository({
    favorites: ["input_number.terrace_brightness"],
    notes: { "input_number.terrace_brightness": "Evening only" },
  });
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
  const flows = new EditorService(editor, noVersions);
  const flowWrites = new FlowWriteGate();
  const snapshots = new HomeSnapshotService(
    entries,
    ha,
    editor,
    () => 0,
    new LiveService(ha),
    nameInFileStub(),
    new DisabledFlowFiles(editor, ha),
  );
  const groups = new GroupsService(ha);
  const helpers =
    groupHelpers === "demo"
      ? new GroupHelpersService(
          new HaGroupsRepository(ha, new DemoHaRestService(fake)),
          categories,
          overlay,
          () => Promise.resolve(),
        )
      : groupHelpers;
  const formulas = new TemplateFormulasService(
    new HaTemplateHelpersRepository(ha, new DemoHaRestService(fake)),
  );
  const service = new RenameService(
    ha,
    entries,
    snapshots,
    new EntityReferences(snapshots, flows, editor, ha, groups, helpers, formulas),
    new FlowReferenceWriter(flows, editor, flowWrites, versions),
    overlay,
    versions,
    groups,
    helpers,
  );

  return { service, editor, overlay, ha, flowWrites, rest: new DemoHaRestService(fake) };
}
