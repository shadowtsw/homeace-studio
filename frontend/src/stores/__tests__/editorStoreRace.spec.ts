import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchFlow, saveFlow } from "@/services/editorService";
import { MAX_FLOWS_LOADING, SAVE_LOADING_WINDOW_MS } from "@/composables/flow/useFlowAnswers";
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

  it("saving A, to B and back to A meanwhile: A opens with the saved version", async () => {
    const editor = await openAndEdit();
    const saving = held();
    vi.mocked(saveFlow).mockReset().mockReturnValueOnce(saving.promise);
    const save = editor.save();

    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("b", "automation.b"));
    await editor.loadFlow("automation.b");
    const backToA = held();
    // The answer to the way back is asked before the save ends; HA then still has v1 for a moment
    vi.mocked(fetchFlow).mockReturnValueOnce(backToA.promise).mockResolvedValueOnce(flowWith("v1"));
    const opening = editor.loadFlow(ID);
    saving.answer(flowWith("v2"));
    await save;
    backToA.answer(flowWith("v1"));
    await opening;

    expect(editor.flow?.entityId).toBe(ID);
    expect(description(editor.flow)).toBe("v2");
    expect(editor.isFlowLoading).toBe(false);
  });

  it("another tab and back while it saves, the load answering first: the save still shows", async () => {
    const editor = await openAndEdit();
    let endSave!: (flow: Flow) => void;
    vi.mocked(saveFlow).mockReset();
    vi.mocked(saveFlow).mockReturnValueOnce(new Promise((resolve) => (endSave = resolve)));
    const saving = editor.save();
    editor.clearFlow();
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("v1"));
    await editor.loadFlow(ID);
    expect(description(editor.editedFlow)).toBe("v2");
    endSave(flowWith("v2"));
    await saving;

    expect(description(editor.flow)).toBe("v2");
    expect(editor.isDirty).toBe(false);
  });

  it("an entry left while it loads never replaces the one opened after it", async () => {
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith("v1"));
    const editor = useEditorStore();
    await editor.loadFlow(ID);
    const slow = held();
    vi.mocked(fetchFlow)
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(flowWith("b", "automation.b"));

    const first = editor.loadFlow("automation.slow");
    await editor.loadFlow("automation.b");
    slow.answer(flowWith("s", "automation.slow"));
    await first;

    expect(editor.flow?.entityId).toBe("automation.b");
    expect(editor.isFlowLoading).toBe(false);
  });

  it("a flow closed while it loads stays closed", async () => {
    const editor = useEditorStore();
    const slow = held();
    vi.mocked(fetchFlow).mockReturnValueOnce(slow.promise);

    const opening = editor.loadFlow(ID);
    editor.clearFlow();
    slow.answer(flowWith("v1"));
    await opening;

    expect(editor.flow).toBeNull();
    expect(editor.isFlowLoading).toBe(false);
  });
});

describe("editorStore: several saves HA has not loaded yet (0.18, Fund 127)", () => {
  const OTHER = "automation.kueche";
  /** What HA answers for each flow; saving changes nothing here, HA is slow. */
  let inHa: Record<string, string>;

  beforeEach(() => {
    setActivePinia(createPinia());
    inHa = { [ID]: "v1", [OTHER]: "k1" };
    vi.mocked(fetchFlow)
      .mockReset()
      .mockImplementation(async (entityId) => flowWith(inHa[entityId] ?? "?", entityId));
    vi.mocked(saveFlow)
      .mockReset()
      .mockImplementation(async ({ entityId, config }) =>
        flowWith(String(config.description), entityId),
      );
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  async function change(editor: ReturnType<typeof useEditorStore>, value: string) {
    editor.applyChange({ type: "set", path: ["description"], value });
    await editor.save();
  }

  it("two flows saved one after the other: back at the first, it shows what was saved", async () => {
    const editor = useEditorStore();
    await editor.loadFlow(ID);
    await change(editor, "v2");
    await editor.loadFlow(OTHER);
    await change(editor, "k2");

    await editor.loadFlow(ID);
    expect(description(editor.flow)).toBe("v2");
    await editor.loadFlow(OTHER);
    expect(description(editor.flow)).toBe("k2");
  });

  it("each flow counts HA's old config as set back 30 s after its own save", async () => {
    const editor = useEditorStore();
    await editor.loadFlow(ID);
    await change(editor, "v2");
    await vi.advanceTimersByTimeAsync(SAVE_LOADING_WINDOW_MS / 2);
    await editor.loadFlow(OTHER);
    await change(editor, "k2");
    await vi.advanceTimersByTimeAsync(SAVE_LOADING_WINDOW_MS / 2);

    await editor.refreshFlow();
    expect(description(editor.flow)).toBe("k2");
    await editor.loadFlow(ID);
    expect(description(editor.flow)).toBe("v1");
  });

  it("the same flow saved three times: none of the older ones comes back", async () => {
    const editor = useEditorStore();
    await editor.loadFlow(ID);
    for (const value of ["v2", "v3", "v4"]) await change(editor, value);

    for (const loading of ["v1", "v2", "v3"]) {
      inHa[ID] = loading;
      await editor.refreshFlow();
      expect(description(editor.flow)).toBe("v4");
    }
    inHa[ID] = "v4";
    await editor.refreshFlow();
    // HA has loaded the last one: an older one now is a change made there
    inHa[ID] = "v2";
    await editor.refreshFlow();
    expect(description(editor.flow)).toBe("v2");
  });

  it("changed and changed back: what was saved in between is not shown", async () => {
    const editor = useEditorStore();
    await editor.loadFlow(ID);
    await change(editor, "v2");
    await change(editor, "v1");

    for (const loading of ["v1", "v2", "v1"]) {
      inHa[ID] = loading;
      await editor.refreshFlow();
      expect(description(editor.flow)).toBe("v1");
    }
  });

  it("a new entity ID right after saving: the save goes along", async () => {
    const renamed = "automation.licht_neu";
    const editor = useEditorStore();
    await editor.loadFlow(ID);
    await change(editor, "v2");
    inHa[renamed] = "v1";
    editor.moveDrafts([{ from: ID, to: renamed }]);

    await editor.loadFlow(renamed);
    expect(description(editor.flow)).toBe("v2");
  });

  it("keeps the saves of a few flows only, the newest ones", async () => {
    const editor = useEditorStore();
    const ids = Array.from({ length: MAX_FLOWS_LOADING + 1 }, (_, n) => `automation.nr_${n}`);
    for (const id of ids) {
      inHa[id] = "alt";
      await editor.loadFlow(id);
      await change(editor, "neu");
    }

    await editor.loadFlow(ids[1] ?? "");
    expect(description(editor.flow)).toBe("neu");
    await editor.loadFlow(ids[0] ?? "");
    expect(description(editor.flow)).toBe("alt");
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
