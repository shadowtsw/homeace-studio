import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchFlow, saveFlow } from "@/services/editorService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import type { Flow } from "@/types/editor";

import { useEntryDrafts } from "../useEntryDrafts";

vi.mock("@/services/editorService", () => ({
  fetchFlow: vi.fn<() => Promise<Flow>>(),
  saveFlow: vi.fn<() => Promise<Flow>>(),
}));
const noteSaved = vi.hoisted(() => vi.fn<(entityId: string) => Promise<void>>());
vi.mock("@/stores/versionsStore", () => ({ useVersionsStore: () => ({ noteSaved }) }));

const OLD = "input_number.licht";
const OLD_NOW = "input_number.licht_alt";
const NEW = "input_number.licht_neu";
/** HA: `licht` becomes `licht_alt`, `licht_neu` becomes `licht`, both in one list. */
const HANDED_ON = [
  { from: OLD, to: OLD_NOW },
  { from: NEW, to: OLD },
];

const settings = (max: number) => ({ min: 0, max, step: 1 }) as never;
const flowOf = (entityId: string, config: Record<string, unknown>) =>
  ({ entityId, kind: "automation", config, isEditable: true }) as unknown as Flow;

/** Renamed in HA while "In HA speichern" waits for the answer (284 finding 5). */
describe("useEntryDrafts, renamed while saving", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchFlow).mockReset();
    vi.mocked(saveFlow).mockReset();
    noteSaved.mockReset();
  });

  it("settings: saved is saved, no dot is left under the new entity ID", () => {
    const drafts = useDraftsStore();
    drafts.keepHelper({ entityId: OLD, saved: settings(10), value: settings(20) });
    const sending = drafts.sendHelper(OLD);
    useEntryDrafts().move([{ from: OLD, to: OLD_NOW }]);

    expect(sending.saved(settings(20))).toBe(false);
    expect(drafts.unsavedIds.size).toBe(0);
  });

  it("settings: not saved, the edits wait under the new entity ID and can be taken back", () => {
    const drafts = useDraftsStore();
    drafts.keepHelper({ entityId: OLD, saved: settings(10), value: settings(20) });
    const sending = drafts.sendHelper(OLD);
    useEntryDrafts().move([{ from: OLD, to: OLD_NOW }]);
    sending.failed();
    expect(drafts.helpers[OLD_NOW]?.value).toEqual(settings(20));

    drafts.keepHelper({ entityId: OLD_NOW, saved: settings(10), value: settings(10) });
    expect(drafts.unsavedIds.size).toBe(0);
  });

  it("handed on: the answer never touches the edits of the entry that has the ID now", () => {
    const drafts = useDraftsStore();
    drafts.keepHelper({ entityId: OLD, saved: settings(10), value: settings(20) });
    drafts.keepHelper({ entityId: NEW, saved: settings(1), value: settings(2) });
    const sending = drafts.sendHelper(OLD);
    useEntryDrafts().move(HANDED_ON);
    sending.saved(settings(20));

    expect(drafts.helpers).toEqual({ [OLD]: { base: settings(1), value: settings(2) } });
  });

  it("gone while saving, its ID handed on: the other entry's edits stay as they are", () => {
    const drafts = useDraftsStore();
    drafts.keepHelper({ entityId: OLD, saved: settings(10), value: settings(20) });
    drafts.keepHelper({ entityId: NEW, saved: settings(1), value: settings(2) });
    const sending = drafts.sendHelper(OLD);
    useEntryDrafts().drop(OLD);
    useEntryDrafts().move([{ from: NEW, to: OLD }]);
    sending.saved(settings(20));

    expect(drafts.helpers).toEqual({ [OLD]: { base: settings(1), value: settings(2) } });
  });

  // Counter-review 286, finding 6: only moves reached what is held
  it("gone while saving, its ID given to a new entry: the answer is nobody's", async () => {
    const [entityId, config] = ["automation.a", { alias: "Of the new one" }];
    const editor = useEditorStore();
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowOf(entityId, { alias: "A" }));
    await editor.loadFlow(entityId);
    editor.applyChange({ type: "set", path: ["alias"], value: "B" });
    let answer: (flow: Flow) => void = () => undefined;
    vi.mocked(saveFlow).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const saving = editor.save();
    useEntryDrafts().drop(entityId);
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowOf(entityId, config));
    const loading = editor.loadFlow(entityId);
    answer(flowOf(entityId, { alias: "B" }));
    await Promise.all([saving, loading]);

    expect(editor.flow?.config).toEqual(config);
    expect(noteSaved).not.toHaveBeenCalled();
  });

  it("a flow: no dot is left, and the page shows what is saved under the new entity ID", async () => {
    const [from, to] = ["automation.a", "automation.b"];
    const editor = useEditorStore();
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowOf(from, { alias: "A" }));
    await editor.loadFlow(from);
    editor.applyChange({ type: "set", path: ["alias"], value: "B" });
    let answer: (flow: Flow) => void = () => undefined;
    vi.mocked(saveFlow).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const saving = editor.save();
    useEntryDrafts().move([{ from, to }]);
    vi.mocked(fetchFlow).mockResolvedValueOnce(flowOf(to, { alias: "A" }));
    await editor.loadFlow(to);
    answer(flowOf(from, { alias: "B" }));

    expect(await saving).toBe(true);
    expect(editor.unsavedIds.size).toBe(0);
    expect(editor.flow).toMatchObject({ entityId: to, config: { alias: "B" } });
    expect(noteSaved).toHaveBeenCalledWith(to);
  });

  it("reading it under the new entity ID waits for the save under the old one", async () => {
    const loadOrder = useLoadOrderStore();
    const order: string[] = [];
    let answer: () => void = () => undefined;
    const saving = loadOrder.save({
      entityId: OLD,
      send: () => new Promise<void>((resolve) => (answer = resolve)).then(() => order.push("save")),
    });
    useEntryDrafts().move([{ from: OLD, to: OLD_NOW }]);
    const loading = loadOrder.load({
      entityId: OLD_NOW,
      fetch: async () => order.push("load"),
    });
    await Promise.resolve();
    answer();
    await Promise.all([saving, loading]);

    expect(order).toEqual(["save", "load"]);
  });
});
