// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchFlow, saveFlow } from "@/services/editorService";
import { duplicateEntry } from "@/services/entriesService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Flow } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useEntryActions } from "../useEntryActions";

vi.mock("@/services/entriesService", async (original) => ({
  ...(await original<typeof import("@/services/entriesService")>()),
  duplicateEntry: vi.fn<typeof duplicateEntry>(),
}));
vi.mock("@/services/editorService", async (original) => ({
  ...(await original<typeof import("@/services/editorService")>()),
  fetchFlow: vi.fn<typeof fetchFlow>(),
  saveFlow: vi.fn<typeof saveFlow>(),
}));

const ORIGINAL = "automation.flur_aus";
const COPY = "automation.flur_aus_kopie";
const original: Flow = {
  entityId: ORIGINAL,
  kind: "automation",
  config: { id: "100", alias: "Flur aus", triggers: [], actions: [{ delay: 1 }, { delay: 2 }] },
  entityNames: {},
  isEditable: true,
};
/** What HA has for the copy: the saved original with its own id and name. */
const copyInHa: Flow = {
  ...original,
  entityId: COPY,
  config: { ...original.config, id: "200", alias: "Flur aus (Kopie)" },
};
const automation = {
  entityId: ORIGINAL,
  name: "Flur aus",
  kind: "automation",
  labels: [],
} as unknown as Entry;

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

/** The open automation with one step deleted, not saved. */
function editOriginal() {
  const editor = useEditorStore();
  editor.flow = original;
  editor.applyChange({ type: "remove", listPath: ["actions"], index: 0 });
  return editor;
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(duplicateEntry).mockReset().mockResolvedValue({ entityId: COPY });
  vi.mocked(fetchFlow).mockReset().mockResolvedValue(copyInHa);
  vi.mocked(saveFlow).mockReset();
  vi.spyOn(useEntriesStore(), "load").mockResolvedValue();
});

describe("useEntryActions: the copy's name (0.18.0)", () => {
  it("an old HA name with a tab and a line break gets spaces, so the copy is not refused", async () => {
    const TAB = String.fromCharCode(9);
    const LINE_BREAK = String.fromCharCode(10);
    const actions = setUp();

    await actions.duplicate({
      entry: { ...automation, name: `Flur${TAB}${TAB}aus${LINE_BREAK}` } as Entry,
    });

    expect(duplicateEntry).toHaveBeenCalledWith({ entityId: ORIGINAL, name: "Flur aus (Kopie)" });
  });
});

describe("useEntryActions: duplicating an entry with unsaved edits (Frage 1, owner 22.12.)", () => {
  it("without unsaved edits it copies at once, as before", async () => {
    const actions = setUp();

    await actions.duplicate({ entry: automation });

    expect(actions.duplicating.value).toBeNull();
    expect(duplicateEntry).toHaveBeenCalledOnce();
    expect(useStudioStore().selectedEntityId).toBe(COPY);
  });

  it("with unsaved edits it asks first and copies nothing yet", async () => {
    editOriginal();
    const actions = setUp();

    await actions.duplicate({ entry: automation, place: "list" });

    expect(actions.duplicating.value).toEqual({ entry: automation, place: "list" });
    expect(duplicateEntry).not.toHaveBeenCalled();
  });

  it("„Abbrechen“ copies nothing and keeps the edits", async () => {
    const editor = editOriginal();
    const actions = setUp();

    await actions.duplicate({ entry: automation });
    actions.cancelDuplicate();

    expect(actions.duplicating.value).toBeNull();
    expect(duplicateEntry).not.toHaveBeenCalled();
    expect(editor.unsavedIds.has(ORIGINAL)).toBe(true);
  });

  it("„Ohne Änderungen“ copies what HA has; the original keeps its edits", async () => {
    const editor = editOriginal();
    const actions = setUp();

    await actions.duplicate({ entry: automation });
    await actions.confirmDuplicate({ withEdits: false });

    expect(duplicateEntry).toHaveBeenCalledOnce();
    expect(editor.unsavedIds.has(COPY)).toBe(false);
    expect(editor.unsavedIds.has(ORIGINAL)).toBe(true);
  });

  it("„Mit Änderungen“: the copy has them unsaved, with its own id and name; nothing is saved", async () => {
    const editor = editOriginal();
    const actions = setUp();

    await actions.duplicate({ entry: automation });
    await actions.confirmDuplicate({ withEdits: true });

    expect(saveFlow).not.toHaveBeenCalled();
    expect(editor.unsavedIds.has(ORIGINAL)).toBe(true);
    expect(useStudioStore().selectedEntityId).toBe(COPY);
    // The copy opens with HA's copy: the edits show on it, with no "changed in HA meanwhile"
    editor.flow = copyInHa;
    expect(editor.isDirty).toBe(true);
    expect(editor.hasRemoteChange).toBe(false);
    expect(editor.editedFlow?.config).toEqual({
      id: "200",
      alias: "Flur aus (Kopie)",
      triggers: [],
      actions: [{ delay: 2 }],
    });
    const toast = useToastStore().toasts.at(-1);
    expect(toast?.detail).toBe(de.toast.duplicatedWithEdits);
  });

  it("the edits stay with the original too", async () => {
    const editor = editOriginal();
    const actions = setUp();

    await actions.duplicate({ entry: automation });
    await actions.confirmDuplicate({ withEdits: true });
    editor.flow = original;

    expect(editor.editedFlow?.config.actions).toEqual([{ delay: 2 }]);
    expect(editor.editedFlow?.config.alias).toBe("Flur aus");
  });

  it("a copy that cannot be read opens without the edits and says so", async () => {
    const editor = editOriginal();
    vi.mocked(fetchFlow).mockRejectedValue(new Error("gone"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const actions = setUp();

    await actions.duplicate({ entry: automation });
    await actions.confirmDuplicate({ withEdits: true });

    expect(useStudioStore().selectedEntityId).toBe(COPY);
    expect(editor.unsavedIds.has(COPY)).toBe(false);
    const texts = useToastStore().toasts.map((toast) => toast.text);
    expect(texts).toContain(de.toast.duplicatedEditsFailed);
    expect(useToastStore().toasts.some((toast) => toast.detail)).toBe(false);
  });
});

describe("useEntryActions: „Mit Änderungen“ for every kind of entry (Frage 1)", () => {
  const HELPER = "input_number.temp";
  const HELPER_COPY = "input_number.temp_kopie";

  async function duplicateWithEdits(entry: Partial<Entry>, copyId: string) {
    vi.mocked(duplicateEntry).mockResolvedValue({ entityId: copyId });
    const actions = setUp();
    await actions.duplicate({ entry: { labels: [], ...entry } as Entry });
    await actions.confirmDuplicate({ withEdits: true });
  }

  it("a helper's settings, a scene's devices, a template's state and blueprint values", async () => {
    const drafts = useDraftsStore();
    drafts.keepHelper({ entityId: HELPER, saved: { min: 0 }, value: { min: 5 } });
    drafts.keepTemplate({
      entityId: HELPER,
      saved: { state: "{{ 1 }}", deviceClass: null },
      value: { state: "{{ 2 }}", deviceClass: null },
    });
    drafts.keepScene({
      entityId: HELPER,
      saved: {},
      value: { "light.a": { state: "on" } },
      added: [{ entityId: "light.a" }] as never,
    });
    drafts.keepBlueprintValues({ entityId: HELPER, saved: { a: 1 }, value: { a: 2 } });

    await duplicateWithEdits({ entityId: HELPER, name: "Temp", kind: "helper" }, HELPER_COPY);

    expect(fetchFlow).not.toHaveBeenCalled();
    expect(drafts.helpers[HELPER_COPY]).toEqual({ base: { min: 0 }, value: { min: 5 } });
    expect(drafts.templates[HELPER_COPY]?.value.state).toBe("{{ 2 }}");
    expect(drafts.scenes[HELPER_COPY]?.added).toEqual([{ entityId: "light.a" }]);
    expect(drafts.blueprintValues[HELPER_COPY]).toEqual({ base: { a: 1 }, value: { a: 2 } });
    expect(drafts.helpers[HELPER]).toEqual({ base: { min: 0 }, value: { min: 5 } });
  });

  it("a copy being saved with the original is not: it is plain unsaved work", async () => {
    const drafts = useDraftsStore();
    drafts.keepHelper({ entityId: HELPER, saved: { min: 0 }, value: { min: 5 } });
    drafts.sendHelper(HELPER);

    await duplicateWithEdits({ entityId: HELPER, name: "Temp", kind: "helper" }, HELPER_COPY);

    expect(drafts.helpers[HELPER_COPY]?.isSending).toBeUndefined();
    expect(drafts.helpers[HELPER]?.isSending).toBe(true);
  });

  it("a group leaves out the members HA does not have, like its copy in HA (leftOutMembers)", async () => {
    const GROUP = "light.flur";
    const GROUP_COPY = "light.flur_kopie";
    const groupDrafts = useGroupDraftsStore();
    const settings = (members: string[]) => ({ members, hideMembers: true, all: false });
    groupDrafts.noteView({
      entityId: GROUP,
      view: {
        kind: "light",
        settings: settings(["light.a", "light.gone"]),
        missing: ["light.gone"],
      },
    });
    groupDrafts.keepEdit({
      entityId: GROUP,
      saved: settings(["light.a", "light.gone"]),
      value: settings(["light.gone", "light.b"]),
      showAgain: ["light.a"],
    });

    await duplicateWithEdits(
      { entityId: GROUP, name: "Flur", kind: "helper", isGroupHelper: true },
      GROUP_COPY,
    );

    expect(groupDrafts.edits[GROUP_COPY]).toEqual({
      base: settings(["light.a"]),
      value: settings(["light.b"]),
      showAgain: [],
    });
    expect(groupDrafts.edits[GROUP]?.showAgain).toEqual(["light.a"]);
  });
});
