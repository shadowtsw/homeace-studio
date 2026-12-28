import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import { ApiError, type HaList } from "@/services/api";
import { fetchFlow, saveFlow } from "@/services/editorService";
import { fetchEntries } from "@/services/entriesService";
import { useEditorStore } from "@/stores/editorStore";
import type { Flow } from "@/types/editor";
import type { Entry } from "@/types/entry";

vi.mock("@/services/editorService", () => ({
  fetchFlow: vi.fn<() => Promise<Flow>>(),
  saveFlow: vi.fn<() => Promise<Flow>>(),
}));
vi.mock("@/services/entriesService", () => ({
  fetchEntries: vi.fn<() => Promise<HaList<Entry>>>(),
}));
vi.mock("@/stores/versionsStore", () => ({
  useVersionsStore: () => ({ noteSaved: vi.fn<() => Promise<void>>() }),
}));

const flowWith = (config: Record<string, unknown>) =>
  ({ entityId: "automation.a", kind: "automation", config, isEditable: true }) as unknown as Flow;
const V1 = { alias: "A", description: "v1" };
const IN_HA = { alias: "A", description: "changed in HA's editor" };
const CHANGED = new ApiError("FLOW_CHANGED_IN_HA", 409, { params: { entityId: "automation.a" } });

async function openV1() {
  const editor = useEditorStore();
  vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(V1));
  await editor.loadFlow("automation.a");
  return editor;
}

/** Speichern-Schutz (0.17.0): saving never overwrites a version in HA the editor did not show. */
describe("editorStore save guard", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchFlow).mockReset();
    vi.mocked(saveFlow).mockReset();
    vi.mocked(fetchEntries).mockReset().mockResolvedValue([]);
  });

  it("sends the config the edits started from", async () => {
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["description"], value: "v2" });
    vi.mocked(saveFlow).mockImplementationOnce(async ({ config }) => flowWith(config));

    expect(await editor.save()).toBe(true);
    expect(vi.mocked(saveFlow).mock.calls[0]?.[0]).toEqual({
      entityId: "automation.a",
      config: { alias: "A", description: "v2" },
      base: V1,
    });
  });

  it("changed in HA: nothing saved, HA's version loaded, the edits and the footer note stay", async () => {
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["alias"], value: "B" });
    vi.mocked(saveFlow).mockRejectedValueOnce(CHANGED);
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(IN_HA));

    expect(await editor.save()).toBe(false);
    expect(editor.flow?.config).toEqual(IN_HA);
    expect(editor.isDirty).toBe(true);
    expect(editor.editedFlow?.config).toEqual({ alias: "B", description: "v1" });
    expect(editor.hasRemoteChange).toBe(true);
    expect(editor.isSaving).toBe(false);
  });

  it("set back in HA right after a save: refused, and the footer says so (finding 131)", async () => {
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["description"], value: "v2" });
    vi.mocked(saveFlow).mockImplementationOnce(async ({ config }) => flowWith(config));
    await editor.save();
    // HA's editor put v1 back; the page takes such an answer for "HA still loads the save" …
    vi.mocked(fetchFlow).mockResolvedValue(flowWith(V1));
    await editor.refreshFlow();
    expect(editor.flow?.config.description).toBe("v2");

    // … until the server, which knows better, refuses the next save
    editor.applyChange({ type: "set", path: ["description"], value: "v3" });
    vi.mocked(saveFlow).mockRejectedValueOnce(CHANGED);

    expect(await editor.save()).toBe(false);
    expect(editor.flow?.config).toEqual(V1);
    expect(editor.editedFlow?.config.description).toBe("v3");
    expect(editor.hasRemoteChange).toBe(true);
  });

  it("refused, and HA's version cannot be read: the refusal itself is told", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["alias"], value: "B" });
    vi.mocked(saveFlow).mockRejectedValueOnce(CHANGED);
    vi.mocked(fetchFlow).mockRejectedValueOnce(new ApiError("HA_UNREACHABLE", 503));

    await expect(editor.save()).rejects.toMatchObject({ messageId: "FLOW_CHANGED_IN_HA" });
    expect(editor.isDirty).toBe(true);
  });

  it("changed once more right then: the note stands already, so the refusal is told (284 finding 6)", async () => {
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["alias"], value: "B" });
    vi.mocked(saveFlow).mockRejectedValue(CHANGED);
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(IN_HA));
    expect(await editor.save()).toBe(false);
    const again = { alias: "A", description: "changed once more" };
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(again));

    await expect(editor.save()).rejects.toMatchObject({ messageId: "FLOW_CHANGED_IN_HA" });
    // The next click goes against what the footer is about now
    expect(editor.flow?.config).toEqual(again);
    expect(editor.isDirty).toBe(true);
    expect(editor.isSaving).toBe(false);
  });

  it("refused since another flow has its entity ID: that one is never named as its change", async () => {
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["alias"], value: "B" });
    vi.mocked(saveFlow).mockRejectedValueOnce(CHANGED);
    // The page had not heard of it: the list read now moves the edits (`useGoneEntries`)
    vi.mocked(fetchEntries).mockImplementationOnce(async () => {
      useEntryDrafts().move([{ from: "automation.a", to: "automation.a_old" }]);
      return [];
    });
    vi.mocked(fetchFlow).mockResolvedValue(flowWith({ alias: "Another one" }));

    await expect(editor.save()).rejects.toMatchObject({ messageId: "FLOW_CHANGED_IN_HA" });
    expect([...editor.unsavedIds]).toEqual(["automation.a_old"]);
    expect(editor.flow?.config).toEqual(V1);
  });

  it("refused as another flow's, and the list did not come: its config is never read over the edits", async () => {
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["alias"], value: "B" });
    vi.mocked(saveFlow).mockRejectedValueOnce(new ApiError("ENTRY_HANDED_ON", 409));
    vi.mocked(fetchFlow).mockResolvedValue(flowWith({ alias: "Another one" }));

    await expect(editor.save()).rejects.toMatchObject({ messageId: "ENTRY_HANDED_ON" });
    expect(fetchEntries).toHaveBeenCalled();
    expect(fetchFlow).toHaveBeenCalledTimes(1);
    expect(editor.editedFlow?.config).toEqual({ alias: "B", description: "v1" });
    expect(editor.flow?.config).toEqual(V1);
  });

  it("saving again after the note overwrites the version the footer showed, on purpose", async () => {
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["alias"], value: "B" });
    vi.mocked(saveFlow).mockRejectedValueOnce(CHANGED);
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(IN_HA));
    await editor.save();
    vi.mocked(saveFlow).mockImplementationOnce(async ({ config }) => flowWith(config));

    expect(await editor.save()).toBe(true);
    expect(vi.mocked(saveFlow).mock.calls[1]?.[0].base).toEqual(IN_HA);
    expect(editor.hasRemoteChange).toBe(false);
  });

  it("a save whose answer was lost: HA holds what the edits would save, the footer names no change", async () => {
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["description"], value: "v2" });
    vi.mocked(saveFlow).mockRejectedValueOnce(new ApiError("HA_UNREACHABLE_SAVING", 503));
    await expect(editor.save()).rejects.toMatchObject({ messageId: "HA_UNREACHABLE_SAVING" });
    // Home Assistant is back and the page reads the flow again: the save had gone through
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith({ alias: "A", description: "v2" }));
    await editor.refreshFlow();

    expect(editor.isDirty).toBe(true);
    expect(editor.hasRemoteChange).toBe(false);

    vi.mocked(saveFlow).mockImplementationOnce(async ({ config }) => flowWith(config));
    expect(await editor.save()).toBe(true);
    // The config the edits started from: the server lets through what HA already has
    expect(vi.mocked(saveFlow).mock.calls[1]?.[0].base).toEqual(V1);
    expect(editor.isDirty).toBe(false);
  });

  it("a lost answer and a new head field: HA wrote it in its own order, still no change named", async () => {
    const editor = useEditorStore();
    const start = { alias: "A", triggers: [], actions: [] };
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(start));
    await editor.loadFlow("automation.a");
    // The first description: the edits have it last, HA writes it after the name
    editor.applyChange({ type: "set", path: ["description"], value: "new" });
    expect(Object.keys(editor.editedFlow?.config ?? {}).at(-1)).toBe("description");
    vi.mocked(saveFlow).mockRejectedValueOnce(new ApiError("HA_UNREACHABLE_SAVING", 503));
    await expect(editor.save()).rejects.toMatchObject({ messageId: "HA_UNREACHABLE_SAVING" });
    const written = { alias: "A", description: "new", triggers: [], actions: [] };
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(written));
    await editor.refreshFlow();

    expect(editor.hasRemoteChange).toBe(false);

    // Another order of the blocks is a change
    const moved = { ...written, actions: [{ delay: 2 }, { delay: 1 }] };
    editor.applyChange({ type: "set", path: ["actions"], value: [{ delay: 1 }, { delay: 2 }] });
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(moved));
    await editor.refreshFlow();

    expect(editor.hasRemoteChange).toBe(true);
  });

  it("read again while someone else saved something different: the footer says so", async () => {
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["description"], value: "v2" });
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(IN_HA));
    await editor.refreshFlow();

    expect(editor.hasRemoteChange).toBe(true);
  });

  it("other errors still throw (HA refuses the config)", async () => {
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["alias"], value: "B" });
    vi.mocked(saveFlow).mockRejectedValueOnce(new ApiError("FLOW_INVALID", 400));

    await expect(editor.save()).rejects.toMatchObject({ messageId: "FLOW_INVALID" });
    expect(editor.isDirty).toBe(true);
  });

  it("after a late reload (dropped since 0.16.3) the next save starts from the saved version", async () => {
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["description"], value: "v2" });
    let answerReload: (flow: Flow) => void = () => undefined;
    vi.mocked(fetchFlow).mockReturnValueOnce(new Promise((resolve) => (answerReload = resolve)));
    const reload = editor.refreshFlow();
    vi.mocked(saveFlow).mockImplementationOnce(async ({ config }) => flowWith(config));
    await editor.save();
    answerReload(flowWith(V1));
    await reload;

    editor.applyChange({ type: "set", path: ["alias"], value: "B" });
    vi.mocked(saveFlow).mockImplementationOnce(async ({ config }) => flowWith(config));

    expect(await editor.save()).toBe(true);
    expect(vi.mocked(saveFlow).mock.calls[1]?.[0]).toMatchObject({
      config: { alias: "B", description: "v2" },
      base: { alias: "A", description: "v2" },
    });
  });
});
