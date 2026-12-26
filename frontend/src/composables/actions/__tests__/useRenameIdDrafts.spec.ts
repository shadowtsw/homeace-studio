// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import de from "@/locales/de";
import { saveFlow } from "@/services/editorService";
import { renameEntity, type RenameResult } from "@/services/renameService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import type { Flow } from "@/types/editor";
import type { RenameTarget } from "@/types/entry";

import { useEntryActions } from "../useEntryActions";

vi.mock("@/services/renameService", async (original) => ({
  ...(await original<typeof import("@/services/renameService")>()),
  renameEntity: vi.fn<() => Promise<RenameResult>>(),
}));
vi.mock("@/services/editorService", async (original) => ({
  ...(await original<typeof import("@/services/editorService")>()),
  saveFlow: vi.fn<typeof saveFlow>(),
}));

const OLD = "light.flur";
const NEW = "light.eingang";
const light = { entityId: OLD, name: "Flur" } as RenameTarget;
const on = (entityId: string) => ({ action: "light.turn_on", target: { entity_id: entityId } });
/** "Abends" as HA has it saved: one step switches the light on. */
const evening: Flow = {
  entityId: "automation.abends",
  kind: "automation",
  config: { id: "1", alias: "Abends", triggers: [], actions: [on(OLD), { delay: 5 }] },
  entityNames: {},
  isEditable: true,
};

function setUp() {
  let actions!: ReturnType<typeof useEntryActions>;
  mount(
    defineComponent({
      setup() {
        actions = useEntryActions();
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  return actions;
}

/** "Abends" open with its delay deleted, not saved. */
function editEvening() {
  const editor = useEditorStore();
  editor.flow = evening;
  editor.applyChange({ type: "remove", listPath: ["actions"], index: 1 });
  return editor;
}

async function renameLight({ withReferences }: { withReferences: boolean }) {
  const actions = setUp();
  actions.startRenameId({ entry: light, preset: null });
  await actions.confirmRenameId({ newEntityId: NEW, withReferences });
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(renameEntity).mockResolvedValue({ entityId: NEW, updated: [], skipped: [] });
  vi.spyOn(useEntriesStore(), "load").mockResolvedValue();
});

describe("„Entity-ID ändern“ with „Verweise“ renames in unsaved edits too (Frage 3)", () => {
  it("another flow's edits name the new ID and stay unsaved", async () => {
    const editor = editEvening();

    await renameLight({ withReferences: true });

    expect(editor.isDirty).toBe(true);
    expect(editor.editedFlow?.config.actions).toEqual([on(NEW)]);
  });

  it("HA's rewritten flow is no change in HA, and saving writes the new ID", async () => {
    const editor = editEvening();
    await renameLight({ withReferences: true });
    // The backend rewrote what HA has saved
    editor.flow = { ...evening, config: { ...evening.config, actions: [on(NEW), { delay: 5 }] } };
    vi.mocked(saveFlow).mockImplementation(({ config }) => Promise.resolve({ ...evening, config }));

    expect(editor.hasRemoteChange).toBe(false);
    await editor.save();

    expect(vi.mocked(saveFlow).mock.calls[0]?.[0].config.actions).toEqual([on(NEW)]);
  });

  it("a step only in the edits gets the new ID too", async () => {
    const editor = useEditorStore();
    editor.flow = { ...evening, config: { ...evening.config, actions: [{ delay: 5 }] } };
    editor.applyChange({ type: "set", path: ["actions", 0], value: on(OLD) });

    await renameLight({ withReferences: true });

    expect(editor.editedFlow?.config.actions).toEqual([on(NEW)]);
    expect(editor.hasRemoteChange).toBe(false);
  });

  it("without „Verweise“ the edits stay as they are", async () => {
    const editor = editEvening();

    await renameLight({ withReferences: false });

    expect(editor.editedFlow?.config.actions).toEqual([on(OLD)]);
  });

  it("group members, members to show again and blueprint values; scenes stay like in HA", async () => {
    const groupDrafts = useGroupDraftsStore();
    const settings = (members: string[]) => ({ members, hideMembers: true, all: false });
    groupDrafts.keepEdit({
      entityId: "light.alle",
      saved: settings([OLD, "light.bad"]),
      value: settings([OLD]),
      showAgain: ["light.bad", OLD],
    });
    const drafts = useDraftsStore();
    drafts.keepBlueprintValues({
      entityId: "automation.bp",
      saved: { lamp: OLD },
      value: { lamp: [OLD, "light.bad"] },
    });
    drafts.keepScene({
      entityId: "scene.abend",
      saved: {},
      value: { [OLD]: { state: "on" } },
      added: [],
    });

    await renameLight({ withReferences: true });

    expect(groupDrafts.edits["light.alle"]).toMatchObject({
      base: settings([NEW, "light.bad"]),
      value: settings([NEW]),
      showAgain: ["light.bad", NEW],
    });
    expect(drafts.blueprintValues["automation.bp"]).toEqual({
      base: { lamp: NEW },
      value: { lamp: [NEW, "light.bad"] },
    });
    expect(Object.keys(drafts.scenes["scene.abend"]?.value ?? {})).toEqual([OLD]);
  });

  it("a service call by name stays, as in HA (`action: script.x` calls the script by its key)", async () => {
    const editor = useEditorStore();
    editor.flow = { ...evening, config: { ...evening.config, actions: [] } };
    editor.applyChange({ type: "set", path: ["actions", 0], value: { action: "script.flur" } });
    vi.mocked(renameEntity).mockResolvedValue({
      entityId: "script.eingang",
      updated: [],
      skipped: [],
    });
    const actions = setUp();

    actions.startRenameId({
      entry: { entityId: "script.flur", name: "Flur" } as RenameTarget,
      preset: null,
    });
    await actions.confirmRenameId({ newEntityId: "script.eingang", withReferences: true });

    expect(editor.editedFlow?.config.actions).toEqual([{ action: "script.flur" }]);
  });

  it("the dialog learns per entry how often unsaved edits name the ID", () => {
    editEvening();
    const drafts = useDraftsStore();
    drafts.keepBlueprintValues({ entityId: "automation.bp", saved: {}, value: { a: OLD, b: OLD } });

    expect(useEntryDrafts().idCounts(OLD)).toEqual({ "automation.abends": 1, "automation.bp": 2 });
    // Its own edits count too once they name the entry itself (Punkt 9); these do not
    expect(useEntryDrafts().idCounts("automation.abends")).toEqual({});
  });
});

describe("a flow that names itself gets its new ID in its own unsaved edits too (Punkt 9)", () => {
  const SELF = "automation.abends";
  const SELF_NEW = "automation.abend";
  const off = (entityId: string) => ({
    action: "automation.turn_off",
    target: { entity_id: entityId },
  });
  /** "Abends" switches itself off in its first step. */
  const offItself: Flow = {
    ...evening,
    config: { ...evening.config, actions: [off(SELF), { delay: 5 }] },
  };

  async function renameItself({ withReferences }: { withReferences: boolean }) {
    const editor = useEditorStore();
    editor.flow = offItself;
    editor.applyChange({ type: "remove", listPath: ["actions"], index: 1 });
    const counts = useEntryDrafts().idCounts(SELF);
    vi.mocked(renameEntity).mockResolvedValue({ entityId: SELF_NEW, updated: [], skipped: [] });
    const actions = setUp();
    actions.startRenameId({
      entry: { entityId: SELF, name: "Abends" } as RenameTarget,
      preset: null,
    });
    await actions.confirmRenameId({ newEntityId: SELF_NEW, withReferences });
    // The list reloads and the new ID opens: HA's flow under the new ID
    const saved = withReferences ? off(SELF_NEW) : off(SELF);
    editor.flow = {
      ...offItself,
      entityId: SELF_NEW,
      config: { ...offItself.config, actions: [saved, { delay: 5 }] },
    };
    return { editor, counts };
  }

  it("names the new ID, stays unsaved and is no change in HA", async () => {
    const { editor, counts } = await renameItself({ withReferences: true });

    expect(counts).toEqual({ [SELF]: 1 });
    expect(editor.isDirty).toBe(true);
    expect(editor.editedFlow?.config.actions).toEqual([off(SELF_NEW)]);
    expect(editor.hasRemoteChange).toBe(false);
  });

  it("keeps the old ID without „Verweise“, like HA's saved flow", async () => {
    const { editor } = await renameItself({ withReferences: false });

    expect(editor.editedFlow?.config.actions).toEqual([off(SELF)]);
    expect(editor.hasRemoteChange).toBe(false);
  });
});
