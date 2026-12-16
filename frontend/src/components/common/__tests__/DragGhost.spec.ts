// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";

import { DRAG_KIND, useDragSession } from "@/composables/dragDrop/useDragSession";

import DragGhost from "../DragGhost.vue";

const session = useDragSession();

function start(name: string, ids = ["light.a"]): void {
  session.begin({
    kind: DRAG_KIND.entity,
    id: ids[0]!,
    ids,
    look: { icon: null, fallback: "mdi-lightbulb", tone: "", name },
  });
}

async function show() {
  const wrapper = mount(DragGhost, { attachTo: document.body, global: { plugins: [createPinia()] } });
  await nextTick();
  return wrapper;
}

const ghost = () => document.querySelector<HTMLElement>(".drag-ghost");

beforeEach(() => setActivePinia(createPinia()));

afterEach(() => {
  session.cancel();
  document.body.innerHTML = "";
});

describe("DragGhost", () => {
  it("shows one row without a drop place under the pointer", async () => {
    start("Kitchen light");
    const wrapper = await show();

    expect(ghost()?.dataset.dragStatus).toBe("none");
    expect(document.querySelector(".drag-ghost__name")?.textContent).toBe("Kitchen light");
    expect(document.querySelector(".drag-ghost__what")).toBeNull();
    wrapper.unmount();
  });

  it("puts what letting go does into a second row; green over a fitting place", async () => {
    start("Kitchen light");
    const wrapper = await show();
    session.status.value = { text: "Loslassen: hierher", isOk: true };
    await nextTick();

    const chip = document.querySelector(".drag-ghost__chip")!;
    expect(chip.children).toHaveLength(2);
    expect(chip.children[0]!.classList).toContain("drag-ghost__who");
    expect(chip.children[1]!.classList).toContain("drag-ghost__what");
    expect(document.querySelector(".drag-ghost__text")?.textContent).toBe("Loslassen: hierher");
    expect(ghost()?.dataset.dragStatus).toBe("ok");
    expect(ghost()?.classList).toContain("drag-ghost--ok");
    expect(document.querySelector(".mdi-cancel")).toBeNull();
    wrapper.unmount();
  });

  it("names the reason in grey with the cancel sign over a place that does not fit", async () => {
    start("Kitchen light");
    const wrapper = await show();
    session.status.value = { text: "Passt nicht", isOk: false };
    await nextTick();

    expect(ghost()?.dataset.dragStatus).toBe("no");
    expect(ghost()?.classList).toContain("drag-ghost--no");
    expect(document.querySelector(".drag-ghost__what .mdi-cancel")).not.toBeNull();
    wrapper.unmount();
  });

  it("counts the ticked rows that come along", async () => {
    start("Kitchen light", ["light.a", "light.b", "light.c"]);
    const wrapper = await show();

    expect(document.querySelector(".drag-ghost__more")?.textContent).toBe("+2");
    wrapper.unmount();
  });
});
