// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import VersionDialogFrame from "../VersionDialogFrame.vue";

let wrapper: ReturnType<typeof setup> | null = null;

function setup() {
  return mount(VersionDialogFrame, {
    props: { title: "Version 2", subtitle: "Heute", diffCount: 3, show: "sideBySide" },
    attrs: { "data-blueprint-version-dialog": "" },
    slots: {
      above: "<div class='picker'>Auswahl</div>",
      default: "<p class='version-dialog__same'>Gleich</p>",
      foot: "<button class='restore'>Zurückholen</button>",
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });
}

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
});

describe("VersionDialogFrame", () => {
  it("puts the attributes on the dialog and the slots in their places", () => {
    wrapper = setup();
    const dialog = wrapper.find("section[role='dialog']");
    expect(dialog.attributes("aria-label")).toBe("Version 2");
    expect(dialog.attributes()).toHaveProperty("data-blueprint-version-dialog");
    expect(wrapper.find(".version-dialog__head h2").text()).toBe("Version 2");
    expect(wrapper.find(".version-dialog__body .version-dialog__same").text()).toBe("Gleich");
    expect(wrapper.find(".version-dialog__foot .restore").exists()).toBe(true);
    // The picker stands between the bar and the scrolling body
    const order = dialog.element.children;
    expect(order[2]?.className).toBe("picker");
  });

  it("closes on Escape and on a click beside the panel", async () => {
    wrapper = setup();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await wrapper.find(".version-dialog").trigger("click");
    expect(wrapper.emitted("close")).toHaveLength(2);
  });
});
