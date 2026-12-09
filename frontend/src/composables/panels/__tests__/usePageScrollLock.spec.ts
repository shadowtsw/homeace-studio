// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, ref, type Ref } from "vue";

import { OWN_SCROLL_ATTRIBUTE, usePageScrollLock } from "../usePageScrollLock";

/** jsdom has no layout: an element with the sizes a browser would give it. */
function scroller({
  height,
  content,
  top = 0,
}: {
  height: number;
  content: number;
  top?: number;
}): HTMLElement {
  const element = document.createElement("div");
  element.style.overflowY = "auto";
  Object.defineProperty(element, "clientHeight", { value: height });
  Object.defineProperty(element, "scrollHeight", { value: content });
  element.scrollTop = top;
  return element;
}

let unmount: (() => void) | null = null;

/** Mounts a component that locks while `isActive` is true. */
function lock(isActive: Ref<boolean> | boolean = true): void {
  const wrapper = mount(
    defineComponent({
      setup() {
        usePageScrollLock(isActive);
        return () => null;
      },
    }),
  );
  unmount = () => wrapper.unmount();
}

/** True when the page would not get the wheel. */
function wheel(target: Element, deltaY: number, extra: WheelEventInit = {}): boolean {
  const event = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true, ...extra });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

function touch(target: Element, fromY: number, toY: number): boolean {
  const at = (y: number) => [{ clientX: 0, clientY: y, target } as unknown as Touch];
  target.dispatchEvent(new TouchEvent("touchstart", { touches: at(fromY), bubbles: true }));
  const move = new TouchEvent("touchmove", { touches: at(toY), bubbles: true, cancelable: true });
  target.dispatchEvent(move);
  return move.defaultPrevented;
}

/** An own list holding one row, the list scrolled to `top`. */
function ownList(sizes: { height: number; content: number; top?: number }) {
  const list = scroller(sizes);
  list.setAttribute(OWN_SCROLL_ATTRIBUTE, "");
  const row = document.createElement("div");
  list.append(row);
  document.body.append(list);
  return { list, row };
}

describe("usePageScrollLock (0.17-Fund 6)", () => {
  afterEach(() => {
    unmount?.();
    unmount = null;
    document.body.innerHTML = "";
  });

  it("keeps the wheel from the page outside the own list", () => {
    lock();
    const page = document.createElement("main");
    document.body.append(page);
    expect(wheel(page, 100)).toBe(true);
  });

  it("lets the list scroll while it has room that way", () => {
    lock();
    const { row } = ownList({ height: 100, content: 300, top: 50 });
    expect(wheel(row, 100)).toBe(false);
    expect(wheel(row, -100)).toBe(false);
  });

  it("stops at the end of the list instead of handing the scroll on", () => {
    lock();
    const { row } = ownList({ height: 100, content: 300, top: 200 });
    expect(wheel(row, 100)).toBe(true);
    expect(wheel(row, -100)).toBe(false);
  });

  it("stops at the top too", () => {
    lock();
    const { row } = ownList({ height: 100, content: 300, top: 0 });
    expect(wheel(row, -100)).toBe(true);
  });

  it("stops in a list too short to scroll", () => {
    lock();
    const { row } = ownList({ height: 100, content: 100 });
    expect(wheel(row, 100)).toBe(true);
  });

  it("lets the panel scroll when an inner part is at its end", () => {
    lock();
    const { list } = ownList({ height: 100, content: 300, top: 50 });
    const inner = scroller({ height: 40, content: 80, top: 40 });
    const line = document.createElement("span");
    inner.append(line);
    list.append(inner);
    expect(wheel(line, 100)).toBe(false);
  });

  it("goes no further than the nearest own list (a picker inside a dialog)", () => {
    lock();
    const { list: dialog } = ownList({ height: 400, content: 900, top: 100 });
    const picker = scroller({ height: 100, content: 300, top: 200 });
    picker.setAttribute(OWN_SCROLL_ATTRIBUTE, "");
    const row = document.createElement("div");
    picker.append(row);
    dialog.append(picker);
    expect(wheel(row, 100)).toBe(true);
  });

  it("leaves Ctrl+wheel to the browser (zoom)", () => {
    lock();
    const page = document.createElement("main");
    document.body.append(page);
    expect(wheel(page, 100, { ctrlKey: true })).toBe(false);
  });

  it("does nothing while the panel is closed", () => {
    const isOpen = ref(false);
    lock(isOpen);
    const page = document.createElement("main");
    document.body.append(page);
    expect(wheel(page, 100)).toBe(false);
    isOpen.value = true;
    expect(wheel(page, 100)).toBe(true);
  });

  it("stops a finger at the end of the list, not inside it", () => {
    lock();
    const { row } = ownList({ height: 100, content: 300, top: 200 });
    // Finger up = scroll down: past the end
    expect(touch(row, 300, 250)).toBe(true);
    // Finger down = scroll up: there is room
    expect(touch(row, 250, 300)).toBe(false);
  });
});
