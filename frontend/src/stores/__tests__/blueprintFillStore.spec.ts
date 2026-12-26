import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { createBlueprintFlow } from "@/services/blueprintsService";
import { runEntryAction } from "@/services/entriesService";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";

/** The real service module, for the types of its mocks. */
type Service = typeof import("@/services/blueprintsService");

vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<typeof import("@/services/blueprintsService")>();

  return {
    ...actual,
    createBlueprintFlow: vi.fn<Service["createBlueprintFlow"]>(),
  };
});
vi.mock("@/services/entriesService", async (original) => {
  const actual = await original<typeof import("@/services/entriesService")>();

  return {
    ...actual,
    runEntryAction: vi.fn<typeof import("@/services/entriesService").runEntryAction>(),
  };
});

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

describe("blueprintFillStore: the identity and place fields", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("changes name, icon, folder and Gleich einschalten through named actions", () => {
    const store = useBlueprintFillStore();
    store.fill = fillOf(true);

    store.setName("Flur Licht");
    store.setIcon("mdi:lamp");
    store.setCategoryPath("Licht/Flur");
    store.setIsOn(false);

    expect(store.fill).toMatchObject({
      name: "Flur Licht",
      icon: "mdi:lamp",
      categoryPath: "Licht/Flur",
      isOn: false,
    });
  });

  it("makes the fill dirty once the name changes, and clean again when it is back", () => {
    const store = useBlueprintFillStore();
    store.fill = fillOf(true);
    store.setName(" Flur ");
    const before = store.isDirty;

    store.setName("Anders");
    expect(store.isDirty).toBe(true);
    store.setName(" Flur ");
    expect(store.isDirty).toBe(before);
  });

  it("does nothing while no fill is open", () => {
    const store = useBlueprintFillStore();

    store.setName("x");
    store.setIcon("x");
    store.setCategoryPath("x");
    store.setIsOn(false);

    expect(store.fill).toBeNull();
  });
});
