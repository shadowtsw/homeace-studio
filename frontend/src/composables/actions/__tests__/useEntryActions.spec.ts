// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { renameEntity, type RenameResult } from "@/services/renameService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Flow } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useEntryActions } from "../useEntryActions";

vi.mock("@/services/renameService", async (original) => ({
  ...(await original<typeof import("@/services/renameService")>()),
  renameEntity: vi.fn<() => Promise<RenameResult>>(),
}));

const GROUP = "light.group_a";
const groupEntry = {
  entityId: GROUP,
  name: "Group A",
  kind: "helper",
  domain: "light",
  isGroupHelper: true,
  labels: [],
} as unknown as Entry;
const settings = (members: string[]) => ({ members, hideMembers: false, all: false });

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

beforeEach(() => setActivePinia(createPinia()));

describe("useEntryActions: deleting an entry with unsaved edits (review R7)", () => {
  it("leaves nothing unsaved behind, so the browser does not ask about it", async () => {
    const groupDrafts = useGroupDraftsStore();
    groupDrafts.keepEdit({
      entityId: GROUP,
      saved: settings(["light.kitchen"]),
      value: settings(["light.kitchen", "light.hall"]),
      showAgain: [],
    });
    vi.spyOn(useEntriesStore(), "deleteEntry").mockResolvedValue();
    const actions = setUp();

    actions.askDelete(groupEntry);
    await actions.confirmDelete();

    expect(groupDrafts.unsavedIds.has(GROUP)).toBe(false);
    expect(useDraftsStore().unsavedIds.has(GROUP)).toBe(false);
  });

  it("keeps the edits when HA refuses the delete", async () => {
    const groupDrafts = useGroupDraftsStore();
    groupDrafts.keepEdit({
      entityId: GROUP,
      saved: settings(["light.kitchen"]),
      value: settings([]),
      showAgain: [],
    });
    vi.spyOn(useEntriesStore(), "deleteEntry").mockRejectedValue(new Error("refused"));
    const actions = setUp();

    actions.askDelete(groupEntry);
    await actions.confirmDelete();

    expect(groupDrafts.unsavedIds.has(GROUP)).toBe(true);
  });
});

describe("useEntryActions: a new entity ID with unsaved edits (Fund 106, owner 21.12.)", () => {
  const OLD = "script.flur_aus";
  const NEW = "script.eingang_aus";
  const flow: Flow = {
    entityId: OLD,
    kind: "script",
    config: { alias: "Flur aus", sequence: [{ delay: 1 }, { delay: 2 }] },
    entityNames: {},
    isEditable: true,
  };

  async function renameWithDraft() {
    const editor = useEditorStore();
    editor.flow = flow;
    editor.applyChange({ type: "remove", listPath: ["sequence"], index: 0 });
    const groupDrafts = useGroupDraftsStore();
    groupDrafts.keepEdit({
      entityId: OLD,
      saved: settings(["light.kitchen"]),
      value: settings([]),
      showAgain: [],
    });
    vi.mocked(renameEntity).mockResolvedValue({ entityId: NEW, updated: [], skipped: [] });
    vi.spyOn(useEntriesStore(), "load").mockResolvedValue();
    const actions = setUp();
    useStudioStore().selectEntry(OLD);

    actions.startRenameId({ entry: { ...groupEntry, entityId: OLD }, preset: null });
    await actions.confirmRenameId({ newEntityId: NEW, withReferences: true });
    return { editor, groupDrafts };
  }

  it("the edits go to the new ID and stay unsaved; nothing is left under the old one", async () => {
    const { editor, groupDrafts } = await renameWithDraft();

    expect(useStudioStore().selectedEntityId).toBe(NEW);
    expect(editor.unsavedIds.has(NEW)).toBe(true);
    expect(editor.unsavedIds.has(OLD)).toBe(false);
    expect(groupDrafts.unsavedIds.has(NEW)).toBe(true);
    expect(groupDrafts.unsavedIds.has(OLD)).toBe(false);
  });

  it("the new ID opens with the edited flow, not with the one HA has", async () => {
    const { editor } = await renameWithDraft();

    // HA has the same flow under the new ID: the rename changes no step
    editor.flow = { ...flow, entityId: NEW };

    expect(editor.isDirty).toBe(true);
    expect(editor.hasRemoteChange).toBe(false);
    expect(editor.editedFlow?.config.sequence).toEqual([{ delay: 2 }]);
  });
});

describe("useEntryActions: renaming with unsaved edits (Fund 104)", () => {
  const SCRIPT = "script.flur_kopie";
  const flow: Flow = {
    entityId: SCRIPT,
    kind: "script",
    config: { alias: "Flur aus (Kopie)", sequence: [{ delay: 1 }, { delay: 2 }] },
    entityNames: {},
    isEditable: true,
  };
  const script = { entityId: SCRIPT, name: "Flur aus (Kopie)", kind: "script" } as Entry;

  function openWithDraft() {
    const editor = useEditorStore();
    editor.flow = flow;
    editor.applyChange({ type: "remove", listPath: ["sequence"], index: 0 });
    vi.spyOn(editor, "refreshFlow").mockResolvedValue();
    vi.spyOn(useEntriesStore(), "updateEntry").mockResolvedValue(null);
    return editor;
  }

  it("the edits stay and go on from the new name HA has as alias now", async () => {
    const editor = openWithDraft();
    const actions = setUp();

    await actions.rename({ entry: script, name: "Eingang aus" });

    expect(editor.isDirty).toBe(true);
    expect(editor.hasRemoteChange).toBe(false);
    expect(editor.editedFlow?.config).toEqual({ alias: "Eingang aus", sequence: [{ delay: 2 }] });
  });

  it("the same through the name field in the properties", async () => {
    const editor = openWithDraft();
    const actions = setUp();

    await actions.save({ entityId: SCRIPT, changes: { name: "Eingang aus" } });

    expect(editor.hasRemoteChange).toBe(false);
    expect(editor.editedFlow?.config.alias).toBe("Eingang aus");
  });

  it("an alias changed in the draft stays the user's", async () => {
    const editor = openWithDraft();
    editor.applyChange({ type: "set", path: ["alias"], value: "Mein Name" });
    const actions = setUp();

    await actions.rename({ entry: script, name: "Eingang aus" });

    expect(editor.editedFlow?.config.alias).toBe("Mein Name");
  });

  it("a flow outside scripts.yaml keeps its alias", async () => {
    const editor = useEditorStore();
    editor.flow = { ...flow, isEditable: false };
    vi.spyOn(useEntriesStore(), "updateEntry").mockResolvedValue(null);
    const actions = setUp();

    await actions.rename({ entry: script, name: "Eingang aus" });

    expect(editor.flow?.config.alias).toBe("Flur aus (Kopie)");
  });
});

describe("useEntryActions: the entity ID is another entry's by now (0.18, Fund 132)", () => {
  it("reads the list again when HA's save guard refuses, so the form follows its entry", async () => {
    const actions = setUp();
    const entries = useEntriesStore();
    vi.spyOn(entries, "updateEntry").mockRejectedValue(new ApiError("FLOW_CHANGED_IN_HA", 409));
    const refresh = vi.spyOn(entries, "refresh").mockResolvedValue(undefined);

    expect(await actions.save({ entityId: "scene.flur", changes: { name: "Flur" } })).toBe(false);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(useToastStore().toasts).toHaveLength(1);
  });

  it("any other refusal reads nothing", async () => {
    const actions = setUp();
    const entries = useEntriesStore();
    vi.spyOn(entries, "updateEntry").mockRejectedValue(new ApiError("INTERNAL_ERROR", 500));
    const refresh = vi.spyOn(entries, "refresh").mockResolvedValue(undefined);

    await actions.save({ entityId: "scene.flur", changes: { name: "Flur" } });

    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("useEntryActions: enabling an automation or script (0.17.3, Fund 112)", () => {
  it("says in the toast that Home Assistant reloaded, in place of the plain 'saved'", async () => {
    const actions = setUp();
    vi.spyOn(useEntriesStore(), "updateEntry").mockResolvedValue("done");

    await actions.save({ entityId: "script.flur", changes: { isDisabled: false } });

    expect(useToastStore().toasts.map((toast) => toast.text)).toEqual([
      de.toast.enabledFlow.script,
    ]);
  });

  it("keeps the plain toast for everything else", async () => {
    const actions = setUp();
    vi.spyOn(useEntriesStore(), "updateEntry").mockResolvedValue(null);

    await actions.save({ entityId: "scene.flur", changes: { isDisabled: false } });

    expect(useToastStore().toasts.map((toast) => toast.text)).toEqual([de.toast.saved]);
  });
});
