import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/services/api";
import { fetchFlow, saveFlow } from "@/services/editorService";
import { useEditorStore } from "@/stores/editorStore";
import type { Flow } from "@/types/editor";

vi.mock("@/services/editorService", () => ({
  fetchFlow: vi.fn<() => Promise<Flow>>(),
  saveFlow: vi.fn<() => Promise<Flow>>(),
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

  it("other errors still throw (HA refuses the config)", async () => {
    const editor = await openV1();
    editor.applyChange({ type: "set", path: ["alias"], value: "B" });
    vi.mocked(saveFlow).mockRejectedValueOnce(new ApiError("FLOW_INVALID", 400));

    await expect(editor.save()).rejects.toMatchObject({ messageId: "FLOW_INVALID" });
    expect(editor.isDirty).toBe(true);
  });

  it("a late reload with an older version cannot slip into HA: the save starts from it and is refused", async () => {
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
    vi.mocked(saveFlow).mockRejectedValueOnce(CHANGED);
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith({ alias: "A", description: "v2" }));

    // The backend sees base v1 while HA has v2 and refuses; nothing of v2 is lost
    expect(vi.mocked(saveFlow).mock.calls.length).toBe(1);
    expect(await editor.save()).toBe(false);
    expect(vi.mocked(saveFlow).mock.calls[1]?.[0].base).toEqual(V1);
    expect(editor.hasRemoteChange).toBe(true);
  });
});
