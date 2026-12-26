// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed, effectScope, nextTick, ref } from "vue";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { BlueprintListRow, OwnVersionsView } from "@/services/blueprintsService";
import { useBlueprintsStore, type BlueprintRead } from "@/stores/blueprintsStore";
import { useOwnBlueprintStore, type OwnDraft } from "@/stores/ownBlueprintStore";

import { useOutsideFile } from "../useOutsideFile";

const recipe = (description: string) =>
  ({
    domain: "automation",
    name: "Flur",
    description,
    ingredients: [],
    flow: {},
  }) as unknown as Recipe;
const target = { domain: "automation", path: "homeace/flur.yaml" } as const;
const row = { ...target, isOwn: true } as unknown as BlueprintListRow;
const versions = { ...target, versions: [], isTrimmedForSize: false, fileHash: "written" };

function setup(fileHash: string | null) {
  const blueprints = useBlueprintsStore();
  const read = {
    status: "ok",
    view: { checked: { isOk: true, recipe: recipe("outside") }, fileHash },
  } as unknown as BlueprintRead;
  vi.spyOn(blueprints, "readOf").mockReturnValue(read);
  const reading = vi.spyOn(blueprints, "read").mockResolvedValue();
  const draft = useOwnBlueprintStore().draftFor(target, recipe("v2"), "written");
  const openVersion = ref<number | null>(null);
  const scope = effectScope();
  const file = scope.run(() =>
    useOutsideFile({
      row: computed(() => row),
      view: computed(() => versions as OwnVersionsView),
      ownDraft: computed<OwnDraft | null>(() => draft),
      openVersion,
    }),
  );
  if (!file) throw new Error("no scope");
  return { ...file, draft, reading, openVersion };
}

describe("useOutsideFile: the main file changed outside HomeAce (0.17.3, Fund 96)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("knows the file only when its hash is not the one HomeAce wrote last", () => {
    expect(setup("written").outsideFile.value).toBeNull();
    expect(setup(null).outsideFile.value).toBeNull();
    expect(setup("edited").outsideFile.value).toEqual({
      recipe: recipe("outside"),
      hash: "edited",
    });
  });

  it("bringing the newest version back starts from the file, so it is a change to save", () => {
    const { draft, restoreInto } = setup("edited");

    restoreInto({ number: 2, recipe: recipe("v2") });

    expect(draft.base).toEqual(recipe("outside"));
    expect(draft.baseHash).toBe("edited");
    expect(draft.recipe).toEqual(recipe("v2"));
    expect(useOwnBlueprintStore().isDirty(draft)).toBe(true);
  });

  it("not changed outside: the draft keeps its base", () => {
    const { draft, restoreInto } = setup("written");

    restoreInto({ number: 1, recipe: recipe("v1") });

    expect(draft.base).toEqual(recipe("v2"));
    expect(draft.baseHash).toBe("written");
  });

  it("opening a version reads the file again, HA says nothing live", async () => {
    const { reading, openVersion } = setup("written");

    openVersion.value = 2;
    await nextTick();

    expect(reading).toHaveBeenCalledWith(row, { force: true });
  });
});
