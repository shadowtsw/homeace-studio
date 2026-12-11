import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchFlow, saveFlow } from "@/services/editorService";
import { SAVE_LOADING_WINDOW_MS, useEditorStore } from "@/stores/editorStore";
import type { Flow } from "@/types/editor";

vi.mock("@/services/editorService", () => ({
  fetchFlow: vi.fn<(entityId: string) => Promise<Flow>>(),
  saveFlow:
    vi.fn<(input: { entityId: string; config: Record<string, unknown> }) => Promise<Flow>>(),
}));
vi.mock("@/stores/versionsStore", () => ({
  useVersionsStore: () => ({ noteSaved: vi.fn<(entityId: string) => Promise<void>>() }),
}));

const ID = "automation.licht";
const flowWith = (description: string, entityId = ID): Flow =>
  ({
    entityId,
    kind: "automation",
    config: { alias: "Licht", description },
    isEditable: true,
  }) as unknown as Flow;

/** An answer the test lets arrive when it wants: what a slow reload looks like. */
function held(): { promise: Promise<Flow>; answer: (flow: Flow) => void } {
  let answer: (flow: Flow) => void = () => undefined;
  const promise = new Promise<Flow>((done) => (answer = done));
  return { promise, answer };
}

/** Opens the flow at v1 and changes its description to v2 (unsaved). */
async function openAndEdit() {
  vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("v1"));
  const editor = useEditorStore();
  await editor.loadFlow(ID);
  editor.applyChange({ type: "set", path: ["description"], value: "v2" });
  vi.mocked(saveFlow).mockResolvedValueOnce(flowWith("v2"));

  return editor;
}

const description = (flow: Flow | null) => flow?.config.description;

describe("editorStore: a late or old answer never replaces a newer save (0.16.3)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchFlow).mockReset();
    vi.mocked(saveFlow).mockReset();
  });

  it("a reload sent before the save that answers after it is dropped", async () => {
    const editor = await openAndEdit();
    const late = held();
    vi.mocked(fetchFlow).mockReturnValueOnce(late.promise);

    const reload = editor.refreshFlow();
    await editor.save();
    late.answer(flowWith("v1"));
    await reload;

    expect(description(editor.flow)).toBe("v2");
    expect(editor.isDirty).toBe(false);

    // The next change starts from v2, so the next save never writes v1 back
    editor.applyChange({ type: "set", path: ["alias"], value: "Licht neu" });
    expect(editor.editedFlow?.config).toEqual({ alias: "Licht neu", description: "v2" });
  });

  it("the reload of the own live message after the save: HA's old config is not shown", async () => {
    const editor = await openAndEdit();
    await editor.save();

    // HA still reloads the flow and answers the old config, then the saved one
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("v1"));
    await editor.refreshFlow();
    expect(description(editor.flow)).toBe("v2");
    expect(editor.hasRemoteChange).toBe(false);

    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("v2"));
    await editor.refreshFlow();
    expect(description(editor.flow)).toBe("v2");
  });

  it("a change in HA after the save still shows, also back to the old config later", async () => {
    const editor = await openAndEdit();
    await editor.save();

    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("v3 aus HA"));
    await editor.refreshFlow();
    expect(description(editor.flow)).toBe("v3 aus HA");

    // HA has answered something else since the save: v1 is a real change now
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("v1"));
    await editor.refreshFlow();
    expect(description(editor.flow)).toBe("v1");
  });

  it("of two reloads, the older answer arriving last is dropped", async () => {
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("v1"));
    const editor = useEditorStore();
    await editor.loadFlow(ID);
    const first = held();
    vi.mocked(fetchFlow).mockReturnValueOnce(first.promise).mockResolvedValueOnce(flowWith("v3"));

    const older = editor.refreshFlow();
    await editor.refreshFlow();
    first.answer(flowWith("v2"));
    await older;

    expect(description(editor.flow)).toBe("v3");
  });

  it("saving one flow while another one loads: the other one still opens", async () => {
    const editor = await openAndEdit();
    const other = held();
    vi.mocked(fetchFlow).mockReturnValueOnce(other.promise);

    const opening = editor.loadFlow("automation.other");
    await editor.save();
    other.answer(flowWith("x", "automation.other"));
    await opening;

    expect(editor.flow?.entityId).toBe("automation.other");
  });
});

describe("editorStore: HA set back to the config before the save (0.17.0, Session 27)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchFlow).mockReset();
    vi.mocked(saveFlow).mockReset();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("after the window the flow is read once more and shows HA's old config with a note", async () => {
    const editor = await openAndEdit();
    await editor.save();
    // HA answers v1: still loading, or someone set it back; nobody can tell yet
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("v1"));
    await editor.refreshFlow();
    editor.applyChange({ type: "set", path: ["alias"], value: "Licht neu" });
    expect(editor.hasRemoteChange).toBe(false);

    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("v1"));
    await vi.advanceTimersByTimeAsync(SAVE_LOADING_WINDOW_MS);

    expect(description(editor.flow)).toBe("v1");
    expect(editor.hasRemoteChange).toBe(true);
    expect(editor.editedFlow?.config).toEqual({ alias: "Licht neu", description: "v2" });
  });

  it("no extra read when HA already answered the saved config", async () => {
    const editor = await openAndEdit();
    await editor.save();
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("v2"));
    await editor.refreshFlow();
    const reads = vi.mocked(fetchFlow).mock.calls.length;

    await vi.advanceTimersByTimeAsync(SAVE_LOADING_WINDOW_MS);

    expect(vi.mocked(fetchFlow).mock.calls.length).toBe(reads);
  });

  it("another entry open by then: nothing is read", async () => {
    const editor = await openAndEdit();
    await editor.save();
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("x", "automation.other"));
    await editor.loadFlow("automation.other");
    const reads = vi.mocked(fetchFlow).mock.calls.length;

    await vi.advanceTimersByTimeAsync(SAVE_LOADING_WINDOW_MS);

    expect(vi.mocked(fetchFlow).mock.calls.length).toBe(reads);
    expect(editor.flow?.entityId).toBe("automation.other");
  });
});
