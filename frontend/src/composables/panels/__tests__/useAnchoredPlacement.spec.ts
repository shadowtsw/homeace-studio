// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defineComponent, h, nextTick, ref, type Ref } from "vue";

import { useAnchoredPlacement } from "../useAnchoredPlacement";

type Box = { left: number; top: number; width: number; height: number };

/**
 * A tile as the browser measures it: its box while it stands on the page and is shown, all zeros
 * once it left the page or its group is folded (jsdom has no layout, so the box is given).
 */
function tile(box: Box): HTMLElement & { box: Box; isHidden: boolean } {
  const element = Object.assign(document.createElement("div"), { box, isHidden: false });
  element.getBoundingClientRect = () => {
    const shown = element.isConnected && !element.isHidden;
    const { left, top, width, height } = shown
      ? element.box
      : { left: 0, top: 0, width: 0, height: 0 };
    return { left, top, width, height, right: left + width, bottom: top + height } as DOMRect;
  };
  return element;
}

/** ResizeObserver is not in jsdom: a stand-in that lets the test say "this element changed size". */
class FakeResizeObserver {
  static all: FakeResizeObserver[] = [];
  targets: Element[] = [];
  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.all.push(this);
  }
  observe(target: Element): void {
    this.targets.push(target);
  }
  unobserve(): void {}
  disconnect(): void {
    this.targets = [];
  }
  static resized(target: Element): void {
    for (const observer of FakeResizeObserver.all.filter((item) => item.targets.includes(target))) {
      observer.callback([], observer as unknown as ResizeObserver);
    }
  }
}

function setup(anchor: HTMLElement) {
  const anchorRef = ref(anchor) as Ref<HTMLElement>;
  let placement!: ReturnType<typeof useAnchoredPlacement>;
  const Host = defineComponent({
    setup() {
      const panel = ref<HTMLElement | null>(null);
      placement = useAnchoredPlacement({ panel, anchor: anchorRef, isSheet: ref(false) });
      return () => h("div", { ref: panel, class: "panel" });
    },
  });
  const wrapper = mount(Host, { attachTo: document.body });
  const panel = wrapper.element as HTMLElement;
  Object.defineProperty(panel, "offsetWidth", { value: 340 });
  Object.defineProperty(panel, "offsetHeight", { value: 200 });
  return { wrapper, anchorRef, placement };
}

describe("useAnchoredPlacement: the panel stays at its anchor, never in the corner (Fund 35)", () => {
  let row: HTMLElement;

  beforeEach(() => {
    window.innerWidth = 1440;
    window.innerHeight = 900;
    FakeResizeObserver.all = [];
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = FakeResizeObserver;
    row = document.createElement("div");
    document.body.append(row);
  });
  afterEach(() => {
    document.body.innerHTML = "";
    delete (window as unknown as { ResizeObserver?: unknown }).ResizeObserver;
  });

  it("sits below its anchor", () => {
    const anchor = tile({ left: 400, top: 300, width: 200, height: 60 });
    row.append(anchor);
    const { placement } = setup(anchor);

    placement.place();

    expect(placement.positionStyle.value).toEqual({ left: "400px", top: "366px" });
  });

  it("stays where it was when its anchor left the page, instead of the top left corner", () => {
    const anchor = tile({ left: 400, top: 300, width: 200, height: 60 });
    row.append(anchor);
    const { placement } = setup(anchor);
    placement.place();

    // The tile moved into another group: the old element is gone, its box all zeros
    anchor.remove();
    placement.place();

    expect(placement.positionStyle.value).toEqual({ left: "400px", top: "366px" });
  });

  it("stays where it was while its anchor is hidden (a folded group)", () => {
    const anchor = tile({ left: 400, top: 300, width: 200, height: 60 });
    row.append(anchor);
    const { placement } = setup(anchor);
    placement.place();

    anchor.isHidden = true;
    window.dispatchEvent(new Event("resize"));

    expect(placement.positionStyle.value).toEqual({ left: "400px", top: "366px" });
  });

  it("follows a new anchor at once, without a scroll", async () => {
    const anchor = tile({ left: 400, top: 300, width: 200, height: 60 });
    row.append(anchor);
    const { placement, anchorRef } = setup(anchor);
    placement.place();

    // The page hangs it at the tile's new place in another group (not the row it watched)
    const otherGroup = document.createElement("div");
    document.body.append(otherGroup);
    const moved = tile({ left: 400, top: 520, width: 200, height: 60 });
    otherGroup.append(moved);
    await flushPromises();
    anchorRef.value = moved;
    await nextTick();

    expect(placement.positionStyle.value).toEqual({ left: "400px", top: "586px" });
  });

  it("follows its anchor when it moves among its neighbours (Nach vorne / Nach hinten)", async () => {
    const before = tile({ left: 400, top: 300, width: 200, height: 60 });
    const anchor = tile({ left: 608, top: 300, width: 200, height: 60 });
    row.append(before, anchor);
    const { placement } = setup(anchor);
    await nextTick();
    placement.place();

    // One place forward: the browser moves the element, no scroll or resize event tells
    anchor.box = { left: 400, top: 300, width: 200, height: 60 };
    row.insertBefore(anchor, before);
    await flushPromises();

    expect(placement.positionStyle.value).toEqual({ left: "400px", top: "366px" });
  });

  it("follows its anchor when it grows (a long name wraps)", async () => {
    const anchor = tile({ left: 400, top: 300, width: 200, height: 60 });
    row.append(anchor);
    const { placement } = setup(anchor);
    await nextTick();
    placement.place();

    anchor.box = { left: 400, top: 300, width: 200, height: 120 };
    FakeResizeObserver.resized(anchor);

    expect(placement.positionStyle.value).toEqual({ left: "400px", top: "426px" });
  });
});
