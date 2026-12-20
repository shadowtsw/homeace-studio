// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { i18n } from "@/i18n";
import { fetchFlow, saveFlow } from "@/services/editorService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useFlowFoldsStore } from "@/stores/flowFoldsStore";
import { useFlowUndoStore } from "@/stores/flowUndoStore";
import { useToastStore } from "@/stores/toastStore";
import type { ConfigPath, Flow, FlowChange } from "@/types/editor";
import { remapFoldedAfter } from "@/utils/flow/foldRemoved";
import { plainCopy } from "@/utils/plainCopy";

vi.mock("@/services/editorService", () => ({
  fetchFlow: vi.fn<() => Promise<Flow>>(),
  saveFlow: vi.fn<() => Promise<Flow>>(),
}));
vi.mock("@/stores/versionsStore", () => ({
  useVersionsStore: () => ({ noteSaved: () => Promise.resolve() }),
}));

const ID = "automation.hall";
/* oxlint-disable unicorn/no-thenable */
const config = {
  triggers: [{ trigger: "event", event_type: "button", id: "press" }],
  actions: [
    { delay: 1 },
    {
      if: [{ condition: "trigger", id: "press" }],
      then: [{ delay: 2 }, { delay: 3 }],
      else: [{ delay: 4 }],
    },
    {
      choose: [
        { conditions: [], sequence: [{ delay: 5 }] },
        { conditions: [], sequence: [] },
      ],
    },
    { delay: 6 },
  ],
};
/* oxlint-enable unicorn/no-thenable */
const flowOf = (entityId: string, own: Record<string, unknown>): Flow =>
  ({
    entityId,
    kind: "automation",
    config: plainCopy(own),
    isEditable: true,
  }) as unknown as Flow;

const remove = (listPath: ConfigPath, index: number): FlowChange => ({
  type: "remove",
  listPath,
  index,
});

async function setup() {
  const editor = useEditorStore();
  const folds = useFlowFoldsStore();
  const toasts = useToastStore();
  await editor.loadFlow(ID);
  return {
    editor,
    folds,
    toasts,
    /** As FlowView sends it: the owner first, then the folded blocks. */
    change(change: FlowChange): void {
      editor.applyChange(change);
      const places = remapFoldedAfter({ ids: folds.foldedOf(ID), change });
      folds.setFolded({ flowId: ID, places });
    },
    now: () => plainCopy(editor.editedFlow?.config) as typeof config,
    offers: () => toasts.toasts.filter((toast) => toast.undo).length,
    errors: () => toasts.toasts.filter((toast) => !toast.undo).length,
    /** "Rückgängig" of the n-th offer, as the message at the bottom does it. */
    undo(index = -1): void {
      const toast = toasts.toasts.filter((item) => item.undo).at(index);
      toasts.dismiss(toast?.id ?? -1);
      toast?.undo?.();
    },
  };
}

describe("„Rückgängig“ after „Löschen“ in the flow editor (0.17.1)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchFlow)
      .mockReset()
      .mockImplementation((id: string) => Promise.resolve(flowOf(id, config)));
    vi.mocked(saveFlow).mockReset();
  });

  it.each<[string, FlowChange]>([
    ["a block", remove(["actions"], 1)],
    ["a block inside", remove(["actions", 1, "then"], 0)],
    ["a trigger", remove(["triggers"], 0)],
    ["an option", remove(["actions", 2, "choose"], 0)],
    ["„Sonst“", { type: "set", path: ["actions", 1, "else"], value: undefined, isBranch: true }],
  ])("brings back %s exactly, and nothing is unsaved", async (_what, change) => {
    const t = await setup();
    t.change(change);
    expect(t.now()).not.toEqual(config);
    expect(t.offers()).toBe(1);

    t.undo();

    expect(JSON.stringify(t.now())).toBe(JSON.stringify(config));
    expect(t.editor.isDirty).toBe(false);
  });

  it("offers nothing for a value that goes, a copy or a move", async () => {
    const t = await setup();
    t.change({ type: "set", path: ["actions", 0, "delay"], value: undefined });
    t.change({ type: "duplicate", listPath: ["actions"], index: 0 });
    t.change({ type: "move", listPath: ["actions"], from: 0, to: 1 });

    expect(t.toasts.toasts).toHaveLength(0);
  });

  it("keeps everything done since", async () => {
    const t = await setup();
    t.change(remove(["actions"], 1));
    t.change({ type: "insert", listPath: ["actions"], item: { delay: 7 } });
    t.change({ type: "set", path: ["actions", 0, "delay"], value: 10 });
    t.undo();

    expect(t.now().actions).toEqual([{ delay: 10 }, ...config.actions.slice(1), { delay: 7 }]);
  });

  it("gives each deleted block its own message; in any order they stand as before", async () => {
    const pairs = [
      [3, 2],
      [2, 2],
      [0, 0],
      [1, 0],
    ] as const;
    for (const [first, second] of pairs) {
      for (const order of [0, -1]) {
        setActivePinia(createPinia());
        // oxlint-disable-next-line no-await-in-loop
        const t = await setup();
        t.change(remove(["actions"], first));
        t.change(remove(["actions"], second));
        expect(t.offers()).toBe(2);
        t.undo(order);
        t.undo();
        expect({ first, second, order, now: t.now() }).toEqual({
          first,
          second,
          order,
          now: config,
        });
      }
    }
  });

  it("folds it again as it was, with the blocks in it, and moves the folded ones below", async () => {
    const t = await setup();
    const places = ["actions.1", "actions.1.then.0", "actions.2"];
    t.folds.setFolded({ flowId: ID, places });
    t.change(remove(["actions"], 1));
    expect([...t.folds.foldedOf(ID)]).toEqual(["actions.1"]);

    t.undo();

    expect([...t.folds.foldedOf(ID)].sort()).toEqual(places);
  });

  it("changes nothing and says so when the block around it is gone; that one still comes back", async () => {
    const t = await setup();
    t.change(remove(["actions", 1, "then"], 1));
    t.change(remove(["actions"], 1));
    const left = t.now();
    t.undo(0);
    expect(t.now()).toEqual(left);
    expect(t.errors()).toBe(1);

    t.undo();
    // oxlint-disable-next-line unicorn/no-thenable
    expect(t.now().actions[1]).toEqual({ ...config.actions[1], then: [{ delay: 2 }] });
  });

  it("brings back a block and then the one that was deleted in it before, newest first", async () => {
    const t = await setup();
    t.change(remove(["actions", 1, "then"], 1));
    t.change(remove(["actions"], 1));
    t.undo();
    t.undo();

    expect(t.now()).toEqual(config);
    expect(t.toasts.toasts.some(({ tone }) => tone === "error")).toBe(false);
    expect(t.editor.isDirty).toBe(false);
  });

  it("does not put „Sonst“ over a new one with steps in it", async () => {
    const t = await setup();
    const path = ["actions", 1, "else"];
    t.change({ type: "set", path, value: undefined, isBranch: true });
    t.change({ type: "set", path, value: [] });
    t.change({ type: "insert", listPath: path, item: { delay: 9 } });
    const left = t.now();
    t.undo();

    expect(t.now()).toEqual(left);
    expect(t.errors()).toBe(1);
  });

  it("does not bring back a check for a trigger ID that has another name by now", async () => {
    const t = await setup();
    t.change(remove(["actions"], 1));
    t.change({ type: "set", path: ["triggers", 0, "id"], value: "hold" });
    const left = t.now();
    t.undo();

    expect(t.now()).toEqual(left);
    expect(t.errors()).toBe(1);
  });

  it("works while another entry is open, only on its own flow", async () => {
    const t = await setup();
    t.change(remove(["actions"], 0));
    await t.editor.loadFlow("automation.other");
    t.editor.applyChange(remove(["actions"], 3));
    t.undo(0);

    expect(t.now().actions).toHaveLength(3);
    await t.editor.loadFlow(ID);
    expect(t.now()).toEqual(config);
    expect(t.editor.isDirty).toBe(false);
  });

  it("does not touch a flow HA changed meanwhile", async () => {
    const t = await setup();
    // Added and deleted again: no draft, the flow shown is HA's
    t.change({ type: "insert", listPath: ["actions"], item: { delay: 7 } });
    t.change(remove(["actions"], 4));
    expect(t.editor.isDirty).toBe(false);
    const other = { ...config, actions: [{ delay: 100 }] };
    vi.mocked(fetchFlow).mockResolvedValue(flowOf(ID, other));
    await t.editor.refreshFlow();
    t.undo();

    expect(t.now()).toEqual(other);
    expect(t.editor.isDirty).toBe(false);
    expect(t.errors()).toBe(1);
  });

  it.each(["discard", "save", "dropDraft"] as const)("ends with %s", async (what) => {
    const t = await setup();
    t.change(remove(["actions"], 0));
    let duringSave: number | undefined;
    vi.mocked(saveFlow).mockImplementation(() => {
      duringSave = t.offers();
      return Promise.resolve(flowOf(ID, { ...config, actions: config.actions.slice(1) }));
    });
    expect(t.offers()).toBe(1);
    if (what === "dropDraft") t.editor.dropDraft(ID);
    else await t.editor[what]();

    expect(t.offers()).toBe(0);
    // Not before HA has saved it: refused, it would be missing (counter-review finding 5)
    expect(duringSave).toBe(what === "save" ? 1 : undefined);
  });

  it("ends for the places of an entry, too, and not for another entry's", () => {
    const flowUndo = useFlowUndoStore();
    const toasts = useToastStore();
    for (const flowId of [`${ID}#after`, `${ID}_2#after`]) {
      flowUndo.changed({
        flowId,
        change: remove(["actions"], 0),
        now: undefined,
        putBack: () => null,
      });
    }
    expect(toasts.toasts).toHaveLength(2);

    useDraftsStore().dropBlueprintValues(ID);

    expect(toasts.toasts).toHaveLength(1);
  });
});

describe("„…“ gelöscht“ names what went (0.17.2)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  function textOf(change: FlowChange, note?: string): string | undefined {
    const putBack = () => null;
    useFlowUndoStore().changed({ flowId: ID, change, now: undefined, putBack, note });
    return useToastStore().toasts.at(-1)?.text;
  }

  it.each<[string, FlowChange]>([
    ["Licht Küche", { type: "remove", listPath: ["actions"], index: 0, name: "Licht Küche" }],
    [
      "Option 2",
      { type: "remove", listPath: ["actions", 2, "choose"], index: 1, name: "Option 2" },
    ],
    [
      "Sonst",
      {
        type: "set",
        path: ["actions", 1, "else"],
        value: undefined,
        isBranch: true,
        name: "Sonst",
      },
    ],
  ])("says „%s“ gelöscht, in the form of a deleted entry", (name, change) => {
    expect(textOf(change)).toBe(i18n.global.t("toast.deleted", { name }));
    expect(textOf(change)).toContain(name);
  });

  it("keeps the line about the ingredients behind it", () => {
    const change: FlowChange = { ...remove(["actions"], 0), name: "Licht Küche" } as FlowChange;
    expect(textOf(change, "„Lampe“ fällt mit weg")).toBe(
      `${i18n.global.t("toast.deleted", { name: "Licht Küche" })}. „Lampe“ fällt mit weg`,
    );
  });

  it("stays short with a long name, and readable without one", () => {
    const long = {
      ...remove(["actions"], 0),
      name: "Leuchte einschalten ".repeat(40),
    } as FlowChange;
    expect(textOf(long)?.length).toBeLessThan(90);
    expect(textOf(remove(["actions"], 0))).toBe(i18n.global.t("flow.undo.deleted"));
  });
});
