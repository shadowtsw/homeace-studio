// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { useBackdropClose } from "../useBackdropClose";

function setup() {
  const close = vi.fn<() => void>();
  const backdrop = document.createElement("div");
  const panel = document.createElement("div");
  backdrop.append(panel);
  const handlers = useBackdropClose(close);
  backdrop.addEventListener("pointerdown", handlers.onPointerdown);
  backdrop.addEventListener("click", handlers.onClick);
  return { close, backdrop, panel };
}

const press = (target: Element) =>
  target.dispatchEvent(new Event("pointerdown", { bubbles: true }));
const click = (target: Element) => target.dispatchEvent(new MouseEvent("click", { bubbles: true }));

describe("useBackdropClose", () => {
  it("stays open when the press began inside and the click lands on the backdrop", () => {
    const { close, backdrop, panel } = setup();
    press(panel);
    click(backdrop);
    expect(close).not.toHaveBeenCalled();
  });

  it("closes when the press began on the backdrop too", () => {
    const { close, backdrop } = setup();
    press(backdrop);
    click(backdrop);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("closes on a click without a press (keyboard, tests)", () => {
    const { close, backdrop } = setup();
    click(backdrop);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("does not close on a click inside", () => {
    const { close, panel } = setup();
    press(panel);
    click(panel);
    expect(close).not.toHaveBeenCalled();
  });

  it("forgets an inside press that ended outside the window: the next click on the backdrop closes", () => {
    const { close, backdrop, panel } = setup();
    press(panel);
    press(backdrop);
    click(backdrop);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("forgets the press after the click: a second click on the backdrop closes", () => {
    const { close, backdrop, panel } = setup();
    press(panel);
    click(backdrop);
    click(backdrop);
    expect(close).toHaveBeenCalledTimes(1);
  });
});
