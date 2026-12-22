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

vi.mock("@/services/renameService", () => ({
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

  it("the dialog learns per entry how often unsaved edits name the ID, the entry's own left out", () => {
    editEvening();
    const drafts = useDraftsStore();
    drafts.keepBlueprintValues({ entityId: "automation.bp", saved: {}, value: { a: OLD, b: OLD } });

    expect(useEntryDrafts().idCounts(OLD)).toEqual({ "automation.abends": 1, "automation.bp": 2 });
    expect(useEntryDrafts().idCounts("automation.abends")).toEqual({});
  });
});
