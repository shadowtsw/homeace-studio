import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { INGREDIENT_ROLE, type Ingredient, type Recipe } from "@/core/blueprints/recipe/recipe";
import { useEntryDrafts } from "@/composables/studio/useEntryDrafts";
import {
  fetchBehind,
  fetchBlueprintValues,
  fetchOwnVersion,
  fetchOwnVersions,
  fetchRunning,
  deleteBlueprint,
  moveToVersion,
  restoreCopy,
  type OwnVersionsView,
} from "@/services/blueprintsService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useToastStore } from "@/stores/toastStore";
import { TARGET_HINT } from "@/utils/blueprints/versionTargets";

/** The real service module, for the types of its mocks. */
type Service = typeof import("@/services/blueprintsService");

vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<typeof import("@/services/blueprintsService")>();

  return {
    ...actual,
    fetchOwnVersions: vi.fn<Service["fetchOwnVersions"]>(),
    fetchOwnVersion: vi.fn<Service["fetchOwnVersion"]>(),
    fetchBehind: vi.fn<Service["fetchBehind"]>(),
    fetchRunning: vi.fn<Service["fetchRunning"]>(),
    fetchBlueprintValues: vi.fn<Service["fetchBlueprintValues"]>(),
    moveToVersion: vi.fn<Service["moveToVersion"]>(),
    deleteBlueprint: vi.fn<Service["deleteBlueprint"]>(),
    restoreCopy: vi.fn<Service["restoreCopy"]>(),
  };
});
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
  fileHash: null,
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
    vi.clearAllMocks();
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

  it("moves the picked ones with only the values the newest version still has, from those read (Fund 65)", async () => {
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
      base: { door: "binary_sensor.tuer", delay: 5 },
    });
    expect(versions.move).toBeNull();
  });

  // Counter-review 284, finding 3: "Wert eintragen …" half filled in, renamed in Home Assistant
  describe("filling in while the automation gets a new entity ID", () => {
    async function filling() {
      const versions = useBlueprintVersionsStore();
      await versions.openMove(target);
      versions.startFilling("automation.bad");
      return versions;
    }

    it("goes on under the new one, and saving moves that one", async () => {
      vi.mocked(moveToVersion).mockResolvedValue({ warnings: [], unusedCopy: null });
      const versions = await filling();
      // Handed on: another automation has the old entity ID from now on
      useEntryDrafts().move([
        { from: "automation.other", to: "automation.bad" },
        { from: "automation.bad", to: "automation.bad_old" },
      ]);

      expect(versions.fillingFor("automation.bad")).toBeNull();
      expect(versions.fillingFor("automation.bad_old")).toMatchObject({ target, number: 3 });
      await versions.finishFilling({ door: "binary_sensor.tuer" });
      expect(moveToVersion).toHaveBeenCalledWith(
        expect.objectContaining({ entityId: "automation.bad_old", number: 3 }),
      );
      expect(versions.filling).toBeNull();
    });

    it("ends when the automation is gone, so another one with its entity ID is not filled in", async () => {
      const versions = await filling();
      useEntryDrafts().drop("automation.other");
      expect(versions.fillingFor("automation.bad")).not.toBeNull();

      useEntryDrafts().drop("automation.bad");
      expect(versions.filling).toBeNull();
    });
  });

  it("asks again for a version recipe that failed instead of keeping the failure (R1-F2)", async () => {
    vi.mocked(fetchOwnVersion).mockRejectedValueOnce(new Error("offline"));
    const versions = useBlueprintVersionsStore();
    await versions.openMove(target);
    await versions.openMove(target);

    // Twice the newest (3), once the older (2): the failed 3 was asked again
    expect(
      vi
        .mocked(fetchOwnVersion)
        .mock.calls.map(([, number]) => number)
        .sort(),
    ).toEqual([2, 3, 3]);
    expect(versions.move?.rows?.[0]?.canPick).toBe(true);
  });

  it("reads the recipes again when the version list changed (blueprint made anew)", async () => {
    const versions = useBlueprintVersionsStore();
    await versions.openMove(target);
    vi.mocked(fetchOwnVersions).mockResolvedValue({
      ...view,
      versions: [{ number: 3, at: "2026-12-10T09:00:00Z", note: "", path: target.path, users: [] }],
    });
    await versions.openMove(target);

    expect(vi.mocked(fetchOwnVersion).mock.calls.filter(([, number]) => number === 3)).toHaveLength(
      2,
    );
  });

  it("reads the rows again after a move stopped half way, so moved ones are no longer picked (R1-F3)", async () => {
    vi.mocked(fetchBehind).mockResolvedValue([
      { entityId: "automation.bad", missing: [], unused: [], number: 2 },
      { entityId: "automation.flur", missing: [], unused: [], number: 2 },
    ]);
    vi.mocked(fetchBlueprintValues).mockResolvedValue({ values: {} } as never);
    vi.mocked(moveToVersion)
      .mockResolvedValueOnce({ warnings: [], unusedCopy: null })
      .mockRejectedValueOnce(new Error("HA gone"));
    const versions = useBlueprintVersionsStore();
    await versions.openMove(target);
    vi.mocked(fetchBehind).mockResolvedValue([
      { entityId: "automation.flur", missing: [], unused: [], number: 2 },
    ]);

    await versions.confirmMove(["automation.bad", "automation.flur"]);

    expect(versions.move?.rows?.map((row) => row.entityId)).toEqual(["automation.flur"]);
    expect(versions.isBusy).toBe(false);
  });
});

describe("blueprintVersionsStore: Datei entfernen (R36-14)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    vi.mocked(fetchOwnVersions).mockResolvedValue(view);
    vi.mocked(deleteBlueprint).mockResolvedValue(undefined);
    vi.mocked(restoreCopy).mockResolvedValue("homeace/bad_v2.yaml");
  });

  it("removes without asking and offers Rückgängig, which writes the copy again", async () => {
    const versions = useBlueprintVersionsStore();
    await versions.load(target);
    await versions.removeCopies(target, ["homeace/bad_v2.yaml"]);

    expect(deleteBlueprint).toHaveBeenCalledWith({
      domain: "automation",
      path: "homeace/bad_v2.yaml",
    });
    const toast = useToastStore().toasts.at(-1);
    expect(toast?.text).toMatch(/^Datei entfernt/);
    expect(toast?.undo).toBeTypeOf("function");

    vi.mocked(fetchOwnVersions).mockClear();
    toast?.undo?.();
    await vi.waitFor(() => expect(fetchOwnVersions).toHaveBeenCalled());
    expect(restoreCopy).toHaveBeenCalledWith({
      target,
      number: 2,
      language: useSettingsStore().locale,
    });
  });

  it("says when writing the copy again failed", async () => {
    vi.mocked(restoreCopy).mockRejectedValue(new Error("down"));
    const versions = useBlueprintVersionsStore();
    await versions.load(target);
    await versions.removeCopies(target, ["homeace/bad_v2.yaml"]);

    useToastStore().toasts.at(-1)?.undo?.();

    await vi.waitFor(() => expect(useToastStore().toasts.at(-1)?.tone).toBe("error"));
  });
});
