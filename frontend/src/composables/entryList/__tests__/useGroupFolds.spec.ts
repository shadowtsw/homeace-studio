import { describe, expect, it } from "vitest";
import { computed, nextTick, ref } from "vue";

import { useGroupFolds } from "../useGroupFolds";

function setup() {
  const search = ref("");
  const resetOn = ref("a");
  const folds = useGroupFolds({
    isSearching: computed(() => search.value !== ""),
    search,
    resetOn,
  });

  return { search, resetOn, folds };
}

describe("useGroupFolds (0.17-Fund 9, 0.17.1)", () => {
  it("uses the default until the user toggles", () => {
    const { folds } = setup();

    expect(folds.isOpen("x", () => false)).toBe(false);
    folds.toggle("x", () => false);
    expect(folds.isOpen("x", () => false)).toBe(true);
  });

  it("a search opens everything, each head can be closed, and the old state returns after it", async () => {
    const { folds, search } = setup();
    folds.toggle("x"); // user closes x
    search.value = "la";
    await nextTick();
    expect(folds.isOpen("x")).toBe(true);
    folds.toggle("x"); // closed in the search
    expect(folds.isOpen("x")).toBe(false);
    search.value = "lam"; // a new text opens all again
    await nextTick();
    expect(folds.isOpen("x")).toBe(true);
    search.value = "";
    await nextTick();
    expect(folds.isOpen("x")).toBe(false); // as before the search
  });

  it("another folder or tile forgets what was folded", async () => {
    const { folds, resetOn } = setup();
    folds.toggle("x");
    resetOn.value = "b";
    await nextTick();

    expect(folds.isOpen("x")).toBe(true);
  });
});
