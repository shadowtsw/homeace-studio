// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useContextMenuStore, type OpenContextMenu } from "@/stores/contextMenuStore";

function menu(anchor: HTMLElement, onPick = vi.fn<(id: string) => void>()): OpenContextMenu {
  return {
    key: "folder:Haus",
    anchor,
    point: null,
    isKeyboard: true,
    isTouch: false,
    title: "Haus",
    items: [{ id: "rename", label: "Umbenennen …" }],
    onPick,
  };
}

describe("contextMenuStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("replaces the content for a next step at the same place", () => {
    const store = useContextMenuStore();
    const anchor = document.createElement("div");
    store.show(menu(anchor));
    store.replace({ title: "Schritt 2", items: [], onPick: vi.fn<(id: string) => void>() });

    expect(store.current).toMatchObject({ title: "Schritt 2", anchor, isKeyboard: false });
  });

  it("gives the focus back to the row after a keyboard close", () => {
    const store = useContextMenuStore();
    document.body.innerHTML = '<div class="row"><button class="open">Haus</button></div>';
    const anchor = document.querySelector<HTMLElement>(".row")!;
    store.show(menu(anchor));
    store.close({ refocus: true });

    expect(document.activeElement).toBe(document.querySelector(".open"));
    expect(store.current).toBeNull();
  });

  it("remembers a close for a moment, so '⋮' of the same row does not reopen it", () => {
    const store = useContextMenuStore();
    store.show(menu(document.createElement("div")));
    store.close();

    expect(store.wasJustClosed("folder:Haus")).toBe(true);
    expect(store.wasJustClosed("folder:Garten")).toBe(false);
    vi.advanceTimersByTime(500);
    expect(store.wasJustClosed("folder:Haus")).toBe(false);
  });

  it("passes a pick to the open menu", () => {
    const store = useContextMenuStore();
    const onPick = vi.fn<(id: string) => void>();
    store.show(menu(document.createElement("div"), onPick));
    store.pick("rename");

    expect(onPick).toHaveBeenCalledWith("rename");
  });
});
