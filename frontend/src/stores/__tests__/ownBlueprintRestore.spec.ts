// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchFlow } from "@/services/editorService";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import type { Flow } from "@/types/editor";
import { plainCopy } from "@/utils/plainCopy";

vi.mock("@/services/editorService", () => ({ fetchFlow: vi.fn<() => Promise<Flow>>() }));
vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<typeof import("@/services/blueprintsService")>();

  return {
    ...actual,
    fetchDevices: vi.fn<() => Promise<unknown>>(() => Promise.resolve([])),
  };
});
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({ load: () => Promise.resolve(), read: () => Promise.resolve() }),
}));

const terrace: Flow = {
  entityId: "automation.terrace",
  kind: "automation",
  isEditable: true,
  entityNames: { "binary_sensor.terrace_motion": "Terrace motion", "light.terrace": "Terrace" },
  config: {
    id: "1",
    alias: "Terrace light",
    triggers: [{ trigger: "state", entity_id: "binary_sensor.terrace_motion", to: "on" }],
    actions: [{ action: "light.turn_on", target: { entity_id: "light.terrace" } }],
  },
};

describe("taking an older version back into the draft (restoreInto)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("takes that version's content, forgets the work so far and remembers the number", async () => {
    const own = useOwnBlueprintStore();
    vi.mocked(fetchFlow).mockResolvedValueOnce(terrace);
    await own.startFromEntry("automation.terrace");
    const draft = own.fresh;
    if (!draft) throw new Error("no draft");
    const older = plainCopy(draft.recipe);
    older.name = "Older name";
    draft.ops = ["added"];
    draft.missing = ["actions.0.x"];
    draft.fallbacks = { key: 1 };

    own.restoreInto(draft, { recipe: older, number: 2 });

    expect(draft.recipe.name).toBe("Older name");
    expect(draft.restoredFrom).toBe(2);
    expect([draft.ops, draft.missing, draft.was, draft.fallbacks]).toEqual([[], [], {}, {}]);
  });

  it("takes a copy, so later changes of the draft leave the version alone", async () => {
    const own = useOwnBlueprintStore();
    vi.mocked(fetchFlow).mockResolvedValueOnce(terrace);
    await own.startFromEntry("automation.terrace");
    const draft = own.fresh;
    if (!draft) throw new Error("no draft");
    const older = plainCopy(draft.recipe);

    own.restoreInto(draft, { recipe: older, number: 1 });
    draft.recipe.name = "Changed later";

    expect(older.name).not.toBe("Changed later");
  });
});
