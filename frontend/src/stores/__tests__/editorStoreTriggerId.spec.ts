import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchFlow } from "@/services/editorService";
import { useEditorStore } from "@/stores/editorStore";
import type { Flow, FlowChange } from "@/types/editor";

vi.mock("@/services/editorService", () => ({
  fetchFlow: vi.fn<() => Promise<Flow>>(),
}));

const OWN = "Hall dimmer · press_release";

const config = {
  alias: "Hall dimmer (Kopie)",
  triggers: [
    {
      trigger: "event.received",
      target: { entity_id: "event.hall_dimmer_action" },
      options: { event_type: ["press_release"] },
      id: OWN,
    },
  ],
  // oxlint-disable-next-line unicorn/no-thenable
  actions: [{ if: [{ condition: "trigger", id: OWN }], then: [] }],
};

const FLOW = {
  entityId: "automation.hall_dimmer_copy",
  kind: "automation",
  config,
  isEditable: true,
} as unknown as Flow;

const kind = (value: string[]): FlowChange => ({
  type: "set",
  path: ["triggers", 0, "options", "event_type"],
  value,
});

/** The draft of a copied button automation whose kind changes (0.17.0, Fund 33). */
describe("editorStore: a trigger ID HomeAce gave follows the kind", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchFlow).mockReset().mockResolvedValue(FLOW);
  });

  it("renames it in the draft only, with its check, as one change", async () => {
    const editor = useEditorStore();
    await editor.loadFlow(FLOW.entityId);

    editor.applyChange(kind(["hold"]));

    const edited = JSON.stringify(editor.editedFlow?.config);
    expect(edited).not.toContain(OWN);
    expect(edited.split("Hall dimmer · hold").length - 1).toBe(2);
    expect(editor.isDirty).toBe(true);
    // HA's flow stays as it was until "In HA speichern"
    expect(editor.flow?.config).toEqual(config);
  });

  it("follows another device with the names the flow tab hands in", async () => {
    const editor = useEditorStore();
    await editor.loadFlow(FLOW.entityId);
    const names: Record<string, string> = {
      "event.hall_dimmer_action": "Hall dimmer",
      "event.bath_dimmer_action": "Bath dimmer",
    };

    editor.applyChange(
      {
        type: "set",
        path: ["triggers", 0, "target", "entity_id"],
        value: "event.bath_dimmer_action",
      },
      { nameOf: (entityId) => names[entityId] ?? null, keysOf: () => ["button"] },
    );

    const edited = JSON.stringify(editor.editedFlow?.config);
    expect(edited.split("Bath dimmer · press_release").length - 1).toBe(2);
  });

  it("has nothing left to save when the kind goes back", async () => {
    const editor = useEditorStore();
    await editor.loadFlow(FLOW.entityId);

    editor.applyChange(kind(["hold"]));
    editor.applyChange(kind(["press_release"]));

    expect(editor.isDirty).toBe(false);
    expect(editor.editedFlow?.config).toEqual(config);
  });
});
