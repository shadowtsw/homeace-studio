// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import type { SegmentedOption } from "@/types/segmented";

import SegmentedControl from "../SegmentedControl.vue";

const options: SegmentedOption<string>[] = [
  { value: "light", label: "Hell" },
  { value: "dark", label: "Dunkel", isDisabled: true },
  { value: "system", label: "System" },
];

function setUp(value = "light") {
  const wrapper = mount(SegmentedControl<string>, {
    props: {
      options,
      label: "Darstellung",
      modelValue: value,
      "onUpdate:modelValue": (next: string) => wrapper.setProps({ modelValue: next }),
    },
    attachTo: document.body,
  });
  return wrapper;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("SegmentedControl: arrow keys (Session 144 Punkt 4, owner 22.12.)", () => {
  it("says it is horizontal, so ↓ ↑ stay the list's", () => {
    expect(setUp().get("[role=radiogroup]").attributes("aria-orientation")).toBe("horizontal");
  });

  it("→ picks the next choice, skips a disabled one, and the focus follows", async () => {
    const wrapper = setUp();
    const radios = wrapper.findAll("[role=radio]");
    (wrapper.get("[role=radio]").element as HTMLElement).focus();

    await radios[0]?.trigger("keydown", { key: "ArrowRight" });

    expect(wrapper.emitted("update:modelValue")).toEqual([["system"]]);
    expect(document.activeElement).toBe(radios[2]?.element);
  });

  it("← goes back, and round from the first to the last", async () => {
    const wrapper = setUp("light");
    const radios = wrapper.findAll("[role=radio]");

    await radios[0]?.trigger("keydown", { key: "ArrowLeft" });

    expect(wrapper.emitted("update:modelValue")).toEqual([["system"]]);
    expect(document.activeElement).toBe(radios[2]?.element);
  });

  it("leaves ↓ ↑ alone: nobody takes them here", async () => {
    const wrapper = setUp();
    const event = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    });

    wrapper.findAll("[role=radio]")[0]?.element.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
  });
});
