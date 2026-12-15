// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";

import { useRecipeTiles } from "../useRecipeTiles";

function setup(isFilling: boolean) {
  const marked = ref<string | null>(null);
  const tileWindow = ref<{ id: string; anchor: HTMLElement } | null>(null);
  const show = {
    forgetPlace: vi.fn<() => void>(),
    pointAtFirst: vi.fn<(key: string) => null>(() => null),
    showIngredient: vi.fn<(key: string) => void>(),
    showFixed: vi.fn<(path: string) => void>(),
    pickedPlace: vi.fn<(place: { key: string; blockId: string }) => void>(),
    scrollTo: vi.fn<(selector: string) => void>(),
  };
  const tiles = useRecipeTiles({
    marked,
    markedFixed: ref(null),
    tileWindow,
    isFilling: () => isFilling,
    show,
  });
  return { tiles, marked, tileWindow, show, anchor: document.createElement("div") };
}

describe("useRecipeTiles (Fund 25)", () => {
  it("a click on a tile marks it and never moves the flow", () => {
    const { tiles, marked, show, anchor } = setup(true);
    tiles.openTile({ key: "a", anchor });
    expect(marked.value).toBe("a");
    expect(show.showIngredient).not.toHaveBeenCalled();
    expect(show.scrollTo).not.toHaveBeenCalled();
    expect(show.forgetPlace).toHaveBeenCalledOnce();
  });

  it("filling in: a click on the marked tile does nothing, no window opens", () => {
    const { tiles, show, tileWindow, anchor } = setup(true);
    tiles.openTile({ key: "a", anchor });
    show.forgetPlace.mockClear();
    tiles.openTile({ key: "a", anchor });
    expect(show.forgetPlace).not.toHaveBeenCalled();
    expect(tileWindow.value).toBeNull();
  });

  it("an own blueprint: the tile opens its window, the place stays when it is the same tile", () => {
    const { tiles, show, tileWindow, anchor } = setup(false);
    tiles.openTile({ key: "a", anchor });
    expect(tileWindow.value?.id).toBe("in:a");
    show.forgetPlace.mockClear();
    tiles.openTile({ key: "a", anchor });
    expect(show.forgetPlace).not.toHaveBeenCalled();
  });

  it("a drop on the tile of a place marks it and points at its place, without moving (Fund 26)", () => {
    const { tiles, marked, tileWindow, show, anchor } = setup(true);
    tiles.openTile({ key: "a", anchor });
    tiles.markForDrop("b");
    expect(marked.value).toBe("b");
    expect(tileWindow.value).toBeNull();
    expect(show.pointAtFirst).toHaveBeenCalledWith("b");
    expect(show.showIngredient).not.toHaveBeenCalled();
    expect(show.scrollTo).not.toHaveBeenCalled();
  });

  it("the jump marks, closes the window and jumps, every time", () => {
    const { tiles, marked, tileWindow, show, anchor } = setup(false);
    tiles.openTile({ key: "a", anchor });
    tiles.jumpToTile("a");
    tiles.jumpToTile("a");
    expect(marked.value).toBe("a");
    expect(tileWindow.value).toBeNull();
    expect(show.showIngredient).toHaveBeenCalledTimes(2);
  });
});
