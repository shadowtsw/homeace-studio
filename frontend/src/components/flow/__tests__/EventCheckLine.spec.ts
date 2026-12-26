// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { computed, ref } from "vue";

import { FLOW_EDITING, FLOW_EVENT_LINES } from "@/composables/flow/flowEditing";
import type { EventCheckLine as Line } from "@/composables/flow/useEventCheckLines";

import EventCheckLine from "../EventCheckLine.vue";

function setup({ line, isEditable = true }: { line: Line | null; isEditable?: boolean }) {
  const lines = new Map(line ? [["triggers.0", line]] : []);

  return mount(EventCheckLine, {
    props: { blockId: "triggers.0" },
    global: {
      provide: {
        [FLOW_EDITING as symbol]: { isEditable: ref(isEditable) },
        [FLOW_EVENT_LINES as symbol]: { lines: computed(() => lines), typesAt: () => null },
      },
    },
  });
}

describe("the line under an event trigger with its link (0.17.0, Fund 29)", () => {
  const text = "Kommt bei jedem „button“. Geprüft in „Dann“: on.";

  it("opens the value menu at the link", async () => {
    const open = vi.fn<(anchor: HTMLElement) => void>();
    const wrapper = setup({ line: { text, more: { label: "Weitere Taste prüfen …", open } } });
    const link = wrapper.get("[data-event-check-more]");

    expect(wrapper.get("[data-event-check]").text()).toBe(`${text} Weitere Taste prüfen …`);
    await link.trigger("click");
    expect(open).toHaveBeenCalledWith(link.element);
  });

  it("is only the line in a flow that cannot be changed, or without a link", () => {
    const more = { label: "Weitere Taste prüfen …", open: () => undefined };

    expect(setup({ line: { text, more }, isEditable: false }).find("button").exists()).toBe(false);
    expect(setup({ line: { text } }).get("[data-event-check]").text()).toBe(text);
  });

  it("shows nothing for a block without a line", () => {
    expect(setup({ line: null }).find("[data-event-check]").exists()).toBe(false);
  });
});
