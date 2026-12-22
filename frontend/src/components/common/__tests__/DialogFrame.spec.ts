// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import DialogFrame from "../DialogFrame.vue";

afterEach(() => {
  document.body.innerHTML = "";
});

/** Mounts a dialog with one element inside and presses Escape there. @returns Whether it closed. */
function pressEscape({ isUsedInside }: { isUsedInside: boolean }): boolean {
  const wrapper = mount(DialogFrame, {
    props: { title: "Neu" },
    slots: { default: '<div class="inside" tabindex="0"></div>' },
    attachTo: document.body,
  });
  const inside = wrapper.get(".inside").element;
  if (isUsedInside) inside.addEventListener("keydown", (event) => event.preventDefault());
  inside.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  const isClosed = wrapper.emitted("close") !== undefined;
  wrapper.unmount();
  return isClosed;
}

describe("DialogFrame: Escape", () => {
  it("closes the dialog", () => {
    expect(pressEscape({ isUsedInside: false })).toBe(true);
  });

  // Fund 108: the code editor closes its search with Escape; the dialog around it stays
  it("stays open when something inside used Escape itself", () => {
    expect(pressEscape({ isUsedInside: true })).toBe(false);
  });
});
