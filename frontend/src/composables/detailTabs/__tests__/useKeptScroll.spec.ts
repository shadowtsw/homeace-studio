// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { computed, defineComponent, h, useTemplateRef } from "vue";

import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";

import { useKeptScroll } from "../useKeptScroll";

const A = "automation.a";
const B = "script.b";
const BOX_HEIGHT = 100;

/** A detail whose box has a height, and content as long as the test says. */
function openDetail() {
  const studio = useStudioStore();
  const tabs = useDetailTabsStore();
  useSettingsStore().isTabsEnabled = true;
  studio.selectEntry(A);
  tabs.openMany([B]);
  studio.selectEntry(A);

  const Detail = defineComponent({
    setup() {
      const box = useTemplateRef<HTMLElement>("box");
      useKeptScroll({ box, entityId: () => studio.selectedEntityId });
      const id = computed(() => studio.selectedEntityId);
      return () => h("div", { ref: "box" }, [h("p", id.value ?? "")]);
    },
  });
  const wrapper = mount(Detail);
  const box = wrapper.element as HTMLElement;
  const size = { content: 1000, box: BOX_HEIGHT, top: 0 };
  Object.defineProperties(box, {
    clientHeight: { get: () => size.box },
    scrollHeight: { get: () => size.content },
    // As in a browser: never further down than the content reaches
    scrollTop: {
      get: () => size.top,
      set: (top: number) => {
        size.top = Math.max(0, Math.min(top, size.content - size.box));
      },
    },
  });

  async function go(entityId: string): Promise<void> {
    studio.selectEntry(entityId);
    await flushPromises();
  }
  /** Loading ends: the content gets longer. */
  async function grow(content: number): Promise<void> {
    size.content = content;
    box.append(document.createElement("p"));
    await flushPromises();
  }
  return { wrapper, box, size, tabs, go, grow };
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe("useKeptScroll", () => {
  it("each open tab comes back where it was", async () => {
    const { box, go } = openDetail();
    box.scrollTop = 300;
    await go(B);
    box.scrollTop = 50;

    await go(A);
    expect(box.scrollTop).toBe(300);
    await go(B);
    expect(box.scrollTop).toBe(50);
  });

  it("waits until the content is long enough again", async () => {
    const { box, size, go, grow } = openDetail();
    box.scrollTop = 300;
    await go(B);
    size.content = 150;

    await go(A);
    expect(box.scrollTop).toBe(50);
    await grow(1000);
    expect(box.scrollTop).toBe(300);

    // Reached: later changes of the content move nothing
    box.scrollTop = 10;
    await grow(1200);
    expect(box.scrollTop).toBe(10);
  });

  it("the user's own scrolling ends the waiting", async () => {
    const { box, size, go, grow } = openDetail();
    box.scrollTop = 300;
    await go(B);
    size.content = 150;
    await go(A);

    box.dispatchEvent(new Event("wheel"));
    box.scrollTop = 20;
    await grow(1000);

    expect(box.scrollTop).toBe(20);
  });

  it("left before the place was reached, it is still the place to come back to", async () => {
    const { box, size, go } = openDetail();
    box.scrollTop = 300;
    await go(B);
    size.content = 150;
    await go(A);
    await go(B);
    size.content = 1000;

    await go(A);

    expect(box.scrollTop).toBe(300);
  });

  it("an entry just opened leaves the box as it is", async () => {
    const { box, go } = openDetail();
    box.scrollTop = 300;

    await go("light.new");

    expect(box.scrollTop).toBe(300);
  });

  it("folded away, the box says 0: the known place stays", async () => {
    const { box, size, tabs, go } = openDetail();
    box.scrollTop = 300;
    await go(B);
    await go(A);
    size.box = 0;

    await go(B);

    expect(tabs.tabs.find((tab) => tab.entityId === A)?.scrollTop).toBe(300);
  });

  it("the place is read when the detail goes, too", () => {
    const { wrapper, box, tabs } = openDetail();
    box.scrollTop = 300;

    wrapper.unmount();

    expect(tabs.active.scrollTop).toBe(300);
  });

  it("does nothing while the tabs rest", async () => {
    const { box, go } = openDetail();
    useSettingsStore().isTabsEnabled = false;
    box.scrollTop = 300;
    await go(B);
    box.scrollTop = 50;

    await go(A);

    expect(box.scrollTop).toBe(50);
  });
});
