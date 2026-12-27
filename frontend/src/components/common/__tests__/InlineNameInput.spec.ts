// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import InlineNameInput from "../InlineNameInput.vue";

const mountWith = (props: { draft?: string; isBusy?: boolean } = {}) =>
  mount(InlineNameInput, { props: { value: "Flur Licht", label: "Umbenennen", ...props } });

describe("InlineNameInput: the field after a failed save (0.17.3, Session 146 point 2)", () => {
  it("starts from the typed name when one is kept, not from the saved one", () => {
    const wrapper = mountWith({ draft: "Flur Licht abends" });

    expect(wrapper.find("input").element.value).toBe("Flur Licht abends");
  });

  it("stays as typed and cannot be changed while the name is being saved", async () => {
    const wrapper = mountWith();
    await wrapper.find("input").setValue("Flur Licht abends");
    await wrapper.find("input").trigger("keydown.enter");
    await wrapper.setProps({ isBusy: true });

    expect(wrapper.emitted("save")).toEqual([["Flur Licht abends"]]);
    expect(wrapper.find("input").attributes("disabled")).toBeDefined();
    expect(wrapper.find("input").attributes("aria-busy")).toBe("true");
    expect(wrapper.find("input").element.value).toBe("Flur Licht abends");
  });

  it("saves the same text again after the save failed, and Esc still discards", async () => {
    const wrapper = mountWith();
    await wrapper.find("input").setValue("Flur Licht abends");
    await wrapper.find("input").trigger("keydown.enter");
    await wrapper.setProps({ isBusy: true });
    await wrapper.setProps({ isBusy: false });

    expect(wrapper.find("input").attributes("disabled")).toBeUndefined();
    await wrapper.find("input").trigger("keydown.enter");
    expect(wrapper.emitted("save")).toHaveLength(2);

    await wrapper.setProps({ isBusy: true });
    await wrapper.setProps({ isBusy: false });
    await wrapper.find("input").trigger("keydown.esc");
    expect(wrapper.emitted("cancel")).toHaveLength(1);
    expect(wrapper.emitted("save")).toHaveLength(2);
  });

  it("saves once as before when nothing fails: leaving the field after Enter does nothing more", async () => {
    const wrapper = mountWith();
    await wrapper.find("input").setValue("Flur Licht abends");
    await wrapper.find("input").trigger("keydown.enter");
    await wrapper.find("input").trigger("blur");

    expect(wrapper.emitted("save")).toHaveLength(1);
  });

  it("a name HA keeps with a blank at its edge is not renamed by opening the field", async () => {
    const wrapper = mount(InlineNameInput, { props: { value: "Flur ", label: "Umbenennen" } });
    await wrapper.find("input").trigger("blur");
    expect(wrapper.emitted("save")).toBeUndefined();
    expect(wrapper.emitted("cancel")).toHaveLength(1);

    // Taking the blank away on purpose still saves
    const again = mount(InlineNameInput, { props: { value: "Flur ", label: "Umbenennen" } });
    await again.find("input").setValue("Flur");
    await again.find("input").trigger("blur");
    expect(again.emitted("save")).toEqual([["Flur"]]);
  });
});
