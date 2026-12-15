import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { createBlueprintFlow } from "@/services/blueprintsService";
import { runEntryAction } from "@/services/entriesService";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";

/** The real service module, for the types of its mocks. */
type Service = typeof import("@/services/blueprintsService");

vi.mock("@/services/blueprintsService", async (original) => ({
  ...(await original<typeof import("@/services/blueprintsService")>()),
  createBlueprintFlow: vi.fn<Service["createBlueprintFlow"]>(),
}));
vi.mock("@/services/entriesService", async (original) => ({
  ...(await original<typeof import("@/services/entriesService")>()),
  runEntryAction: vi.fn<typeof import("@/services/entriesService").runEntryAction>(),
}));

const fillOf = (isOn: boolean): BlueprintFill => ({
  target: { domain: "automation", path: "demo/light_on_motion.yaml" },
  recipe: { ingredients: [] } as unknown as Recipe,
  blueprintName: "Light on motion",
  name: " Flur ",
  icon: "",
  categoryPath: "",
  areaId: null,
  labelIds: [],
  isOn,
  values: {},
  suggested: [],
  marked: null,
});

describe("blueprintFillStore: create", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(createBlueprintFlow).mockReset();
    vi.mocked(runEntryAction).mockReset();
  });

  it("hands Gleich einschalten to the backend, which switches off in the same request (R1-F1)", async () => {
    vi.mocked(createBlueprintFlow).mockResolvedValue({
      entityId: "automation.flur",
      warnings: [],
      isPlaced: true,
      isLeftOn: true,
    });
    const store = useBlueprintFillStore();
    store.fill = fillOf(false);

    const created = await store.create();

    expect(vi.mocked(createBlueprintFlow).mock.calls[0]?.[0]).toMatchObject({
      name: "Flur",
      isOn: false,
    });
    // Nothing more from the browser: a closed tab can no longer leave it on
    expect(runEntryAction).not.toHaveBeenCalled();
    expect(created?.isLeftOn).toBe(true);
  });
});
