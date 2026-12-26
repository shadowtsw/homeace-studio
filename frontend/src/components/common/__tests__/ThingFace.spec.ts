// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import ThingFace from "@/components/common/ThingFace.vue";

describe("ThingFace", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows an entry with the color of its kind, name and second line, and no state", () => {
    const wrapper = mount(ThingFace, {
      props: { kind: "entry", block: "x-row", fallback: "mdi-script-text", tone: "kind-script" },
      slots: { name: "Evening", sub: "Skript · Terrasse" },
    });

    expect(wrapper.classes()).toContain("thing-face--entry");
    expect(wrapper.get(".thing-face__icon").classes()).toEqual(
      expect.arrayContaining(["x-row__icon", "kind-script"]),
    );
    expect(wrapper.get(".thing-face__name").text()).toBe("Evening");
    expect(wrapper.get(".thing-face__sub").text()).toBe("Skript · Terrasse");
    expect(wrapper.find(".thing-face__state").exists()).toBe(false);
  });

  it("shows an entity with the symbol of its domain and its state on the right", () => {
    const wrapper = mount(ThingFace, {
      props: { kind: "entity", block: "x-row", fallback: "mdi-lightbulb", state: "Ein" },
      slots: { name: "Lamp" },
    });

    expect(wrapper.get(".thing-face__icon .mdi").classes()).toContain("mdi-lightbulb");
    expect(wrapper.get(".thing-face__state").text()).toBe("Ein");
    expect(wrapper.get(".thing-face__state").classes()).toContain("x-row__state");
  });

  it("leaves the second line out when the row gives none", () => {
    const wrapper = mount(ThingFace, {
      props: { kind: "entity", block: "x-row", fallback: "mdi-lightbulb" },
      slots: { name: "Lamp" },
    });

    expect(wrapper.find(".thing-face__sub").exists()).toBe(false);
  });
});
