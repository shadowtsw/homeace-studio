// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

import type { RecipePlace } from "@/utils/blueprints/recipeFlow";
import { scrollToPlace } from "@/utils/scrollToPlace";

import { useRecipeShow } from "../useRecipeShow";

vi.mock("@/utils/scrollToPlace", () => ({ scrollToPlace: vi.fn<() => void>() }));

const places: RecipePlace[] = [
  { key: "a", blockId: "actions.0" },
  { key: "b", blockId: "actions.1" },
  { key: "a", blockId: "actions.2.then.0" },
];

function setup() {
  document.body.innerHTML = `<div id="root"><div data-block-id="actions.0"></div>
    <div data-block-id="actions.1"></div><div data-block-id="actions.2.then.0"></div></div>`;
  const marked = ref<string | null>("a");
  const markedFixed = ref<string | null>(null);
  const show = useRecipeShow({
    root: ref(document.getElementById("root")),
    marked,
    markedFixed,
    places: ref(places),
    blockOfFixed: (path) => (path === "p" ? "actions.1" : null),
  });

  return { show, marked, markedFixed };
}

const scrolledTo = () =>
  vi.mocked(scrollToPlace).mock.calls.map(([element]) => (element as HTMLElement).dataset.blockId);

describe("useRecipeShow", () => {
  beforeEach(() => vi.mocked(scrollToPlace).mockClear());
  afterEach(() => document.body.replaceChildren());

  it("jumps to the place of the ingredient just clicked, not of the one marked before (Fund 25)", async () => {
    const { show, marked } = setup();
    // The model of the page above still holds "a" in the moment "b" is clicked
    expect(marked.value).toBe("a");
    show.showIngredient("b");
    await nextTick();
    expect(scrolledTo()).toEqual(["actions.1"]);
    expect(show.placeIndex.value).toBe(0);
  });

  it("points at the first place for a drop on its tile, without moving (Fund 26)", async () => {
    const { show } = setup();
    expect(show.pointAtFirst("a")).toEqual({ key: "a", blockId: "actions.0" });
    expect(show.currentBlock.value).toBe("actions.0");
    await nextTick();
    expect(scrolledTo()).toEqual([]);
    expect(show.pointAtFirst("gone")).toBeNull();
    expect(show.placeIndex.value).toBe(-1);
  });

  it("knows no place for an ingredient the flow does not use, and does not jump", async () => {
    const { show } = setup();
    show.showIngredient("gone");
    await nextTick();
    expect(show.placeIndex.value).toBe(-1);
    expect(scrolledTo()).toEqual([]);
  });

  it("goes from place to place and round with ▲ ▼", async () => {
    const { show } = setup();
    show.showIngredient("a");
    show.step(1);
    expect(show.currentBlock.value).toBe("actions.2.then.0");
    show.step(1);
    expect(show.currentBlock.value).toBe("actions.0");
    show.step(-1);
    await nextTick();
    expect(show.currentBlock.value).toBe("actions.2.then.0");
    expect(scrolledTo().at(-1)).toBe("actions.2.then.0");
  });

  it("finds the index of a place clicked in the flow among those of its ingredient", () => {
    const { show } = setup();
    show.pickedPlace({ key: "a", blockId: "actions.2.then.0" });
    expect(show.placeIndex.value).toBe(1);
  });

  it("points at the step of a fixed value, and at a step shown from the share page", async () => {
    const { show, markedFixed } = setup();
    markedFixed.value = "p";
    show.showFixed("p");
    await nextTick();
    expect(show.currentBlock.value).toBe("actions.1");
    markedFixed.value = null;
    show.showStep("actions.0");
    expect(show.currentBlock.value).toBe("actions.0");
  });
});

describe("useRecipeShow: clicking a tile only marks it (Fund 25)", () => {
  beforeEach(() => vi.mocked(scrollToPlace).mockClear());
  afterEach(() => document.body.replaceChildren());

  it("knows which ingredients have a place in the flow", () => {
    const { show } = setup();
    expect(show.hasPlace("a")).toBe(true);
    expect(show.hasPlace("gone")).toBe(false);
  });

  it("forgetting the place makes no place current and does not scroll", async () => {
    const { show } = setup();
    show.showIngredient("a");
    await nextTick();
    vi.mocked(scrollToPlace).mockClear();
    show.forgetPlace();
    await nextTick();
    expect(show.placeIndex.value).toBe(-1);
    expect(show.currentBlock.value).toBeNull();
    expect(scrollToPlace).not.toHaveBeenCalled();
  });

  it("jumps to the first place every time, also twice in a row", async () => {
    const { show } = setup();
    show.showIngredient("a");
    show.showIngredient("a");
    await nextTick();
    expect(scrolledTo()).toEqual(["actions.0", "actions.0"]);
  });
});
