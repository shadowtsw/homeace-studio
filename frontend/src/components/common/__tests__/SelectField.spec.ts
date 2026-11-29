// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import SelectField from "../SelectField.vue";

// jsdom lays nothing out, so it has no scrollIntoView
Element.prototype.scrollIntoView = () => undefined;

const OPTIONS = [
  { value: "light", label: "Hell" },
  { value: "dark", label: "Dunkel" },
  { value: "system", label: "System" },
  { value: "sand", label: "Sand" },
];

function setup(modelValue = "dark") {
  const wrapper = mount(SelectField, {
    props: {
      modelValue,
      options: OPTIONS,
      "onUpdate:modelValue": (value: string | number | null) =>
        wrapper.setProps({ modelValue: value as string }),
      "aria-label": "Helligkeit",
    },
    attachTo: document.body,
  });
  const button = wrapper.get("button");
  const key = (name: string) => button.trigger("keydown", { key: name });
  return { wrapper, button, key };
}

describe("SelectField", () => {
  it("shows the chosen label on a button that carries the field's attributes", () => {
    const { button } = setup();

    expect(button.text()).toBe("Dunkel");
    expect(button.attributes("aria-label")).toBe("Helligkeit");
    expect(button.classes()).toContain("field-input");
  });

  it("opens on ↓ at the chosen option, moves and picks with Enter", async () => {
    const { wrapper, key } = setup();

    await key("ArrowDown");
    expect(wrapper.findAll("[role=option]")).toHaveLength(4);
    expect(wrapper.find(".select-field__option--active").text()).toBe("Dunkel");

    await key("ArrowDown");
    await key("Enter");
    expect(wrapper.props("modelValue")).toBe("system");
    expect(wrapper.find("[role=listbox]").exists()).toBe(false);
  });

  it("closes on Escape without picking, and keeps the Escape from the dialog around it", async () => {
    const { wrapper, button, key } = setup();
    let reachedDialog = false;
    document.body.addEventListener("keydown", () => (reachedDialog = true), { once: true });

    await key("ArrowDown");
    await key("ArrowDown");
    await button.trigger("keydown", { key: "Escape", bubbles: true });

    expect(wrapper.find("[role=listbox]").exists()).toBe(false);
    expect(wrapper.props("modelValue")).toBe("dark");
    expect(reachedDialog).toBe(false);
  });

  it("jumps to the next option starting with a typed letter", async () => {
    const { wrapper, key } = setup("light");

    await key("s");
    expect(wrapper.props("modelValue")).toBe("system");
    await key("ArrowDown");
    expect(wrapper.find(".select-field__option--active").text()).toBe("System");
  });

  it("picks with a click", async () => {
    const { wrapper, button } = setup();

    await button.trigger("click");
    await wrapper.findAll("[role=option]")[0]?.trigger("mousedown");

    expect(wrapper.props("modelValue")).toBe("light");
  });
});
