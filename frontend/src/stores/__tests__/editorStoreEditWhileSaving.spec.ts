// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/services/api";
import { fetchFlow, saveFlow } from "@/services/editorService";
import { useEditorStore } from "@/stores/editorStore";
import { useToastStore } from "@/stores/toastStore";
import type { Flow, FlowChange } from "@/types/editor";

vi.mock("@/services/editorService", () => ({
  fetchFlow: vi.fn<(entityId: string) => Promise<Flow>>(),
  saveFlow: vi.fn<(input: { entityId: string }) => Promise<Flow>>(),
}));
vi.mock("@/stores/versionsStore", () => ({
  useVersionsStore: () => ({ noteSaved: vi.fn<(entityId: string) => Promise<void>>() }),
}));

type Config = Record<string, unknown>;

const ID = "automation.licht";
const OTHER = "automation.other";
const step = (seconds: number) => ({ delay: { seconds } });
const IN_HA: Config = { alias: "Licht", actions: [step(1), step(2), step(3)] };
const flowWith = (config: Config, entityId = ID): Flow =>
  ({ entityId, kind: "automation", config, isEditable: true }) as unknown as Flow;

const remove = (index: number): FlowChange => ({ type: "remove", listPath: ["actions"], index });
const rename = (value: string): FlowChange => ({ type: "set", path: ["alias"], value });

/** Opens the flow, changes it and starts saving; the test lets HA's answer arrive. */
async function startSaving(change: FlowChange = rename("Gesendet")) {
  vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(IN_HA));
  const editor = useEditorStore();
  await editor.loadFlow(ID);
  editor.applyChange(change);

  let answer: (flow: Flow) => void = () => undefined;
  let refuse: (error: unknown) => void = () => undefined;
  vi.mocked(saveFlow).mockReturnValueOnce(
    new Promise<Flow>((resolve, reject) => {
      answer = resolve;
      refuse = reject;
    }),
  );
  const saving = editor.save();
  const sent = editor.editedFlow?.config ?? {};

  return {
    editor,
    sent,
    /** HA saved what was sent; `written`: in its own order or spelling. */
    async finish(written: Config = sent) {
      answer(flowWith(written));
      return saving;
    },
    async fail(error: unknown) {
      refuse(error);
      return saving;
    },
  };
}

const offers = () => useToastStore().toasts.filter((toast) => toast.undo);
const errors = () => useToastStore().toasts.filter((toast) => toast.tone === "error");

/** Review finding 2 (Session 119): work done while "In HA speichern" runs was thrown away. */
describe("editorStore: edited on while saving (0.17.1)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchFlow).mockReset();
    vi.mocked(saveFlow).mockReset();
  });

  it("keeps what was changed since sending, on the saved version, and saves it next", async () => {
    const { editor, sent, finish } = await startSaving();
    editor.applyChange(rename("Danach"));

    expect(await finish()).toBe(true);

    expect(editor.flow?.config).toEqual(sent);
    expect(editor.editedFlow?.config).toEqual({ ...IN_HA, alias: "Danach" });
    expect(editor.isDirty).toBe(true);
    expect([...editor.unsavedIds]).toEqual([ID]);
    expect(editor.hasRemoteChange).toBe(false);

    vi.mocked(saveFlow).mockImplementationOnce(async ({ config }) => flowWith(config));
    expect(await editor.save()).toBe(true);
    expect(vi.mocked(saveFlow).mock.calls[1]?.[0]).toEqual({
      entityId: ID,
      config: { ...IN_HA, alias: "Danach" },
      base: sent,
    });
    expect(editor.isDirty).toBe(false);
  });

  it("nothing changed since sending: nothing is left to save, as before", async () => {
    const { editor, sent, finish } = await startSaving();

    await finish();

    expect(editor.isDirty).toBe(false);
    expect(editor.editedFlow?.config).toEqual(sent);
  });

  it("a block deleted while saving keeps its „Rückgängig“, one deleted before does not", async () => {
    const { editor, sent, finish } = await startSaving(remove(0));
    editor.applyChange(remove(0));

    await finish();

    expect(editor.editedFlow?.config.actions).toEqual([step(3)]);
    expect(offers()).toHaveLength(1);
    offers()[0]?.undo?.();
    expect(editor.editedFlow?.config).toEqual(sent);
    // Back at what HA has
    expect(editor.isDirty).toBe(false);
    expect(errors()).toHaveLength(0);
  });

  it("a refused save leaves „Rückgängig“ of what was deleted before, and it works", async () => {
    const { editor, fail } = await startSaving(remove(0));
    await expect(fail(new Error("refused"))).rejects.toThrow("refused");

    expect(offers()).toHaveLength(1);
    offers()[0]?.undo?.();
    expect(editor.editedFlow?.config).toEqual(IN_HA);
    expect(editor.isDirty).toBe(false);
  });

  it("HA takes longer to refuse than the message stands: „Rückgängig“ is shown again", async () => {
    const { editor, fail } = await startSaving(remove(0));
    const toasts = useToastStore();
    // Its time is over while the user goes on with something else
    toasts.dismiss(offers()[0]!.id);
    editor.applyChange(remove(0));
    toasts.dismiss(offers()[0]!.id);
    await expect(fail(new Error("refused"))).rejects.toThrow("refused");

    expect(offers()).toHaveLength(1);
    offers()[0]?.undo?.();
    expect(editor.editedFlow?.config.actions).toEqual([step(1), step(3)]);
    expect(errors()).toHaveLength(0);
  });

  it("„Rückgängig“ while it is saved: the block is back, as a change against the saved one", async () => {
    const { editor, sent, finish } = await startSaving(remove(0));
    offers()[0]?.undo?.();
    expect(editor.editedFlow?.config).toEqual(IN_HA);
    await finish();

    expect(editor.flow?.config).toEqual(sent);
    expect(editor.editedFlow?.config).toEqual(IN_HA);
    expect(editor.isDirty).toBe(true);
    expect(editor.hasRemoteChange).toBe(false);
    expect(offers()).toHaveLength(0);
    expect(errors()).toHaveLength(0);
  });

  it("„Rückgängig“ back to what was sent leaves nothing to save, also in HA's own order", async () => {
    const { editor, finish } = await startSaving();
    editor.applyChange(remove(0));
    const written = { actions: IN_HA.actions, alias: "Gesendet" };

    await finish(written);
    expect(editor.isDirty).toBe(true);
    offers()[0]?.undo?.();

    expect(editor.isDirty).toBe(false);
    expect(editor.editedFlow?.config).toEqual(written);
  });

  it("„Rückgängig“ of a block deleted while saving works with another entry open", async () => {
    const { editor, sent, finish } = await startSaving();
    editor.applyChange(remove(0));
    editor.applyChange(remove(0));
    await finish();
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith({ alias: "Other" }, OTHER));
    await editor.loadFlow(OTHER);

    offers()[1]?.undo?.();
    expect([...editor.unsavedIds]).toEqual([ID]);
    offers()[0]?.undo?.();

    expect(errors()).toHaveLength(0);
    expect([...editor.unsavedIds]).toEqual([]);
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(sent));
    await editor.loadFlow(ID);
    expect(editor.editedFlow?.config).toEqual(sent);
  });

  it("changed back to the old state while saving: that is a change against the saved one", async () => {
    const { editor, sent, finish } = await startSaving();
    editor.applyChange(rename("Licht"));
    expect(editor.isDirty).toBe(true);

    await finish();

    expect(editor.flow?.config).toEqual(sent);
    expect(editor.editedFlow?.config).toEqual(IN_HA);
    expect(editor.isDirty).toBe(true);
    expect(editor.hasRemoteChange).toBe(false);
  });

  it("changed back while saving, and HA refuses: nothing is left to save", async () => {
    const { editor, fail } = await startSaving();
    editor.applyChange(rename("Licht"));

    await expect(fail(new ApiError("FLOW_INVALID", 400))).rejects.toMatchObject({
      messageId: "FLOW_INVALID",
    });

    expect(editor.isDirty).toBe(false);
    expect(editor.editedFlow?.config).toEqual(IN_HA);
  });

  it("HA refuses: what was sent and what was changed since stays, with „Rückgängig“", async () => {
    const { editor, sent, fail } = await startSaving();
    editor.applyChange(remove(1));

    await expect(fail(new ApiError("FLOW_INVALID", 400))).rejects.toMatchObject({
      messageId: "FLOW_INVALID",
    });

    expect(editor.editedFlow?.config).toEqual({ ...sent, actions: [step(1), step(3)] });
    offers()[0]?.undo?.();
    expect(editor.editedFlow?.config).toEqual(sent);
  });

  it("the own live message after the save (HA still has the old flow) is no change in HA", async () => {
    const { editor, sent, finish } = await startSaving();
    editor.applyChange(rename("Danach"));
    await finish();

    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(IN_HA));
    await editor.refreshFlow();

    expect(editor.flow?.config).toEqual(sent);
    expect(editor.hasRemoteChange).toBe(false);
    expect(editor.editedFlow?.config.alias).toBe("Danach");
  });

  it("another entry opened while saving: the newer work waits on the saved version", async () => {
    const { editor, sent, finish } = await startSaving();
    editor.applyChange(rename("Danach"));
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith({ alias: "Other" }, OTHER));
    await editor.loadFlow(OTHER);
    await finish();

    expect(editor.flow?.entityId).toBe(OTHER);
    expect([...editor.unsavedIds]).toEqual([ID]);

    // HA still answers the flow from before the save
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowWith(IN_HA));
    await editor.loadFlow(ID);
    expect(editor.flow?.config).toEqual(sent);
    expect(editor.editedFlow?.config.alias).toBe("Danach");
    expect(editor.hasRemoteChange).toBe(false);
  });

  it("deleted in HA while saving: nothing comes back as unsaved", async () => {
    const { editor, finish } = await startSaving();
    editor.applyChange(rename("Danach"));
    editor.dropDraft(ID);

    await finish();

    expect([...editor.unsavedIds]).toEqual([]);
  });
});
