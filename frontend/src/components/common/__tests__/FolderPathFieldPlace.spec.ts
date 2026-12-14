// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import FolderPathField from "../FolderPathField.vue";

const i18n = () => createI18n({ legacy: false, locale: "de", messages: { de } });
const FOLDERS = ["Haus", "Haus/Küche", "Garten"];

/** The field's box in the window, as a small dialog near the bottom would place it. */
function fieldAt(box: { left: number; top: number; width: number; height: number }) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    ...box,
    right: box.left + box.width,
    bottom: box.top + box.height,
    x: box.left,
    y: box.top,
    toJSON: () => ({}),
  } as DOMRect);
}

function field() {
  return mount(FolderPathField, {
    props: { folders: FOLDERS, label: "Ordner", modelValue: "" },
    global: { plugins: [i18n()] },
    attachTo: document.body,
  });
}

describe("FolderPathField: the tree sits fixed in the window (0.17-Fund 7)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("opens below the field with its full height when there is room, as wide as the field", async () => {
    window.innerWidth = 1280;
    window.innerHeight = 900;
    fieldAt({ left: 400, top: 200, width: 360, height: 36 });
    const wrapper = field();

    await wrapper.get(".folder-path-field__open").trigger("click");

    const style = wrapper.get(".folder-path-field__panel").attributes("style");
    expect(style).toContain("top: 240px");
    expect(style).toContain("left: 400px");
    expect(style).toContain("width: 360px");
    expect(style).toContain("max-height: 340px");
    wrapper.unmount();
  });

  it("opens upwards near the bottom of the window, never past its edges", async () => {
    window.innerWidth = 390;
    window.innerHeight = 700;
    // A small dialog: the field sits low and runs to the right edge of a phone
    fieldAt({ left: 200, top: 600, width: 180, height: 36 });
    const wrapper = field();

    await wrapper.get(".folder-path-field__open").trigger("click");

    const style = wrapper.get(".folder-path-field__panel").attributes("style");
    expect(style).toContain("bottom: 104px");
    expect(style).not.toContain("top:");
    // 260 wide at least, moved left so it ends 12 px before the edge
    expect(style).toContain("width: 260px");
    expect(style).toContain("left: 118px");
    wrapper.unmount();
  });

  it("closes when something around scrolls, not when the tree itself scrolls", async () => {
    window.innerWidth = 1280;
    window.innerHeight = 900;
    fieldAt({ left: 400, top: 200, width: 360, height: 36 });
    const wrapper = field();
    await wrapper.get(".folder-path-field__open").trigger("click");

    wrapper.get(".folder-tree-panel__tree").element.dispatchEvent(new Event("scroll"));
    await wrapper.vm.$nextTick();
    expect(wrapper.find(".folder-path-field__panel").exists()).toBe(true);

    document.dispatchEvent(new Event("scroll"));
    await wrapper.vm.$nextTick();
    expect(wrapper.find(".folder-path-field__panel").exists()).toBe(false);
    wrapper.unmount();
  });
});
