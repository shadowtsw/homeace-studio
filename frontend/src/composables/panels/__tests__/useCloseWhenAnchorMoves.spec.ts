// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, h } from "vue";

import { useCloseWhenAnchorMoves } from "../useCloseWhenAnchorMoves";

/** An anchor whose box the test moves (jsdom has no layout). */
function anchorAt(top: number): HTMLElement & { top: number } {
  const element = Object.assign(document.createElement("button"), { top });
  element.getBoundingClientRect = () =>
    ({ left: 100, top: element.top, width: 80, height: 30 }) as DOMRect;
  document.body.append(element);
  return element;
}

function open(anchor: HTMLElement, isIgnored = false) {
  let closed = 0;
  const Host = defineComponent({
    setup() {
      useCloseWhenAnchorMoves({
        anchor: () => anchor,
        isIgnored: () => isIgnored,
        onClose: () => closed++,
      });
      return () => h("div");
    },
  });
  const wrapper = mount(Host, { attachTo: document.body });
  return { wrapper, closed: () => closed };
}

describe("useCloseWhenAnchorMoves: a scroll closes only when it moved the anchor (0.17.3)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("stays open for a late scroll event that did not move the anchor", () => {
    const anchor = anchorAt(300);
    const menu = open(anchor);

    document.dispatchEvent(new Event("scroll"));

    expect(menu.closed()).toBe(0);
    menu.wrapper.unmount();
  });

  it("tolerates a few pixels of drift", () => {
    const anchor = anchorAt(300);
    const menu = open(anchor);

    anchor.top = 303;
    document.dispatchEvent(new Event("scroll"));

    expect(menu.closed()).toBe(0);
    menu.wrapper.unmount();
  });

  it("closes when the scroll moved the anchor away", () => {
    const anchor = anchorAt(300);
    const menu = open(anchor);

    anchor.top = 220;
    document.dispatchEvent(new Event("scroll"));

    expect(menu.closed()).toBe(1);
    menu.wrapper.unmount();
  });

  it("closes when the anchor left the page (box all zeros)", () => {
    const anchor = anchorAt(300);
    const menu = open(anchor);

    anchor.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 }) as DOMRect;
    document.dispatchEvent(new Event("scroll"));

    expect(menu.closed()).toBe(1);
    menu.wrapper.unmount();
  });

  it("stays open for a scroll it is told to ignore, even when the anchor moved", () => {
    const anchor = anchorAt(300);
    const menu = open(anchor, true);

    anchor.top = 100;
    document.dispatchEvent(new Event("scroll"));

    expect(menu.closed()).toBe(0);
    menu.wrapper.unmount();
  });
});
