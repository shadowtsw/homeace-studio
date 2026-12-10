import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "@/core/blueprints/recipe";
import {
  fetchBehind,
  fetchBlueprintValues,
  fetchOwnVersion,
  fetchOwnVersions,
  fetchRunning,
  moveToVersion,
  type OwnVersionsView,
} from "@/services/blueprintsService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { TARGET_HINT } from "@/utils/blueprints/versionTargets";

/** The real service module, for the types of its mocks. */
type Service = typeof import("@/services/blueprintsService");

vi.mock("@/services/blueprintsService", async (original) => ({
  ...(await original<typeof import("@/services/blueprintsService")>()),
  fetchOwnVersions: vi.fn<Service["fetchOwnVersions"]>(),
  fetchOwnVersion: vi.fn<Service["fetchOwnVersion"]>(),
  fetchBehind: vi.fn<Service["fetchBehind"]>(),
  fetchRunning: vi.fn<Service["fetchRunning"]>(),
  fetchBlueprintValues: vi.fn<Service["fetchBlueprintValues"]>(),
  moveToVersion: vi.fn<Service["moveToVersion"]>(),
  deleteBlueprint: vi.fn<Service["deleteBlueprint"]>(),
}));
// After moving, the list and the check-up read again; here only the dialog is under test
vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({ load: () => Promise.resolve() }),
}));
vi.mock("@/stores/checkupStore", () => ({
  useCheckupStore: () => ({ load: () => Promise.resolve() }),
}));

const target = { domain: "automation" as const, path: "homeace/bad.yaml" };
const ingredient = (key: string, name: string): Ingredient =>
  ({ key, name, role: INGREDIENT_ROLE.required }) as Ingredient;
const v2 = { ingredients: [ingredient("door", "Tür"), ingredient("delay", "Dauer")] } as Recipe;
const v3 = { ingredients: [ingredient("door", "Tür")] } as Recipe;
const view: OwnVersionsView = {
  ...target,
  isTrimmedForSize: false,
  versions: [
    {
      number: 2,
      at: "2026-12-08T10:00:00Z",
      note: "Dauer neu",
      path: "homeace/bad_v2.yaml",
      users: ["automation.bad"],
    },
    { number: 3, at: "2026-12-08T11:00:00Z", note: "Dauer fest", path: target.path, users: [] },
  ],
};

describe("blueprintVersionsStore: moving on (E3 c)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchOwnVersions).mockResolvedValue(view);
    vi.mocked(fetchOwnVersion).mockImplementation((_, number) =>
      Promise.resolve(number === 3 ? v3 : v2),
    );
    vi.mocked(fetchBehind).mockResolvedValue([
      { entityId: "automation.bad", missing: [], unused: ["delay"], number: 2 },
    ]);
    vi.mocked(fetchRunning).mockResolvedValue([]);
  });

  it("fills the dialog with its rows once the answers are in", async () => {
    const versions = useBlueprintVersionsStore();
    await versions.openMove(target, ["automation.bad"]);

    expect(versions.move?.number).toBe(3);
    expect(versions.move?.rows).toEqual([
      {
        entityId: "automation.bad",
        from: 2,
        hints: [{ kind: TARGET_HINT.unused, names: ["Dauer"] }],
        canPick: true,
      },
    ]);
    expect(versions.move?.changes).toEqual(["Dauer fest"]);
    expect(versions.move?.changesFrom).toBe(2);
  });

  it("drops the answer of an earlier opening", async () => {
    const versions = useBlueprintVersionsStore();
    const first = versions.openMove(target, ["automation.other"]);
    const second = versions.openMove(target, ["automation.bad"]);
    await Promise.all([first, second]);

    expect(versions.move?.only).toEqual(["automation.bad"]);
    expect(versions.move?.rows?.map((row) => row.entityId)).toEqual(["automation.bad"]);
  });

  it("moves the picked ones with only the values the newest version still has", async () => {
    vi.mocked(fetchBlueprintValues).mockResolvedValue({
      values: { door: "binary_sensor.tuer", delay: 5 },
    } as never);
    vi.mocked(moveToVersion).mockResolvedValue({ warnings: [], unusedCopy: null });
    const versions = useBlueprintVersionsStore();
    await versions.openMove(target);
    await versions.confirmMove(["automation.bad"]);

    expect(moveToVersion).toHaveBeenCalledWith({
      entityId: "automation.bad",
      number: 3,
      values: { door: "binary_sensor.tuer" },
    });
    expect(versions.move).toBeNull();
  });
});
