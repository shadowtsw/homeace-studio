// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { computed, effectScope, nextTick } from "vue";

import { CATEGORY_FILTER } from "@/constants/entries";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";
import { useFlowFoldsStore } from "@/stores/flowFoldsStore";
import { useStudioStore } from "@/stores/studioStore";

import { useDetailLeaving } from "../useDetailLeaving";

const ID = "automation.licht";
const FOLDED = "actions.1";

/** An open page whose flow the app opened a block in; `isOpen` says whether it stands open still. */
function setup(flowId = ID) {
  const folds = useFlowFoldsStore();
  effectScope().run(() => useDetailLeaving({ entry: computed(() => null) }));
  return {
    open(): void {
      folds.setFolded({ flowId, places: [FOLDED] });
      folds.openForView({ flowId, places: [FOLDED] });
    },
    async isOpen(): Promise<boolean> {
      await nextTick();
      return folds.openedOf(flowId).has(FOLDED);
    },
  };
}

describe("useDetailLeaving: what the app opened in a flow ends with its page (Fund 46)", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("stays while the entry is open, also when a folder is picked beside it", async () => {
    const studio = useStudioStore();
    studio.selectEntry(ID);
    const page = setup();
    page.open();
    studio.category = "Licht/Flur";
    expect(await page.isOpen()).toBe(true);

    studio.selectEntry("input_boolean.gast");
    expect(await page.isOpen()).toBe(false);
    // Back on the entry it is folded as the user had it
    studio.selectEntry(ID);
    expect(await page.isOpen()).toBe(false);
  });

  it("stays while a blueprint is filled in, also when the navigation narrows its list", async () => {
    const studio = useStudioStore();
    const fillStore = useBlueprintFillStore();
    studio.category = CATEGORY_FILTER.blueprints;
    const target = { domain: "automation", path: "demo/climate.yaml" };
    fillStore.fill = { target } as BlueprintFill;
    const page = setup("fill:automation:demo/climate.yaml");
    page.open();
    studio.category = "Licht/Flur";
    studio.category = CATEGORY_FILTER.all;
    expect(await page.isOpen()).toBe(true);

    fillStore.fill = null;
    expect(await page.isOpen()).toBe(false);
  });
});
