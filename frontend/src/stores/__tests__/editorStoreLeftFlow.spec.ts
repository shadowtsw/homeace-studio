import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchFlow, saveFlow } from "@/services/editorService";
import { useEditorStore } from "@/stores/editorStore";
import type { Flow } from "@/types/editor";

vi.mock("@/services/editorService", () => ({
  fetchFlow: vi.fn<(entityId: string) => Promise<Flow>>(),
  saveFlow:
    vi.fn<(input: { entityId: string; config: Record<string, unknown> }) => Promise<Flow>>(),
}));
vi.mock("@/stores/versionsStore", () => ({
  useVersionsStore: () => ({ noteSaved: vi.fn<(entityId: string) => Promise<void>>() }),
}));

const LEFT = "automation.flur";
const NEXT = "automation.kueche";
const flowOf = (entityId: string, description = "v1"): Flow =>
  ({
    entityId,
    kind: "automation",
    config: { alias: entityId, description },
    isEditable: true,
  }) as unknown as Flow;

/** The user edits one flow and opens the next one, which HA has not answered yet. */
async function leaveEdited() {
  vi.mocked(fetchFlow).mockResolvedValueOnce(flowOf(LEFT));
  const editor = useEditorStore();
  await editor.loadFlow(LEFT);
  editor.applyChange({ type: "set", path: ["description"], value: "v2" });

  let answer: (flow: Flow) => void = () => undefined;
  vi.mocked(fetchFlow).mockReturnValueOnce(new Promise((done) => (answer = done)));
  const loading = editor.loadFlow(NEXT);

  return { editor, loading, answer: () => answer(flowOf(NEXT)) };
}

describe("editorStore: while the next flow loads, nothing acts on the one that was left", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchFlow).mockReset();
    vi.mocked(saveFlow).mockReset();
  });

  it("nothing is unsaved in the open flow, so its page shows no save footer", async () => {
    const { editor, loading, answer } = await leaveEdited();

    expect(editor.isDirty).toBe(false);
    expect(editor.flow).toBeNull();

    answer();
    await loading;
    expect(editor.flow?.entityId).toBe(NEXT);
    expect(editor.isDirty).toBe(false);
  });

  it("'Verwerfen' and 'In HA speichern' leave the edits of the other flow alone", async () => {
    const { editor, loading, answer } = await leaveEdited();

    editor.discard();
    expect(await editor.save()).toBe(false);
    expect(saveFlow).not.toHaveBeenCalled();
    expect([...editor.unsavedIds]).toEqual([LEFT]);
    answer();
    await loading;

    vi.mocked(fetchFlow).mockResolvedValueOnce(flowOf(LEFT));
    await editor.loadFlow(LEFT);
    expect(editor.isDirty).toBe(true);
    expect(editor.editedFlow?.config.description).toBe("v2");
  });

  it("the open flow stays on the page while it is read again", async () => {
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowOf(LEFT));
    const editor = useEditorStore();
    await editor.loadFlow(LEFT);

    vi.mocked(fetchFlow).mockReturnValueOnce(new Promise(() => undefined));
    void editor.loadFlow(LEFT);
    expect(editor.flow?.entityId).toBe(LEFT);
  });
});
