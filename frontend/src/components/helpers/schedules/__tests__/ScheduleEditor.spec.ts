// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import { emptyWeek, type HaScheduleWeek } from "@/core/schedules/scheduleFormat";
import de from "@/locales/de";

import ScheduleEditor from "../ScheduleEditor.vue";

const COMFORT = { mode: "Comfort", temperature: 21.5 };
const SCOPE_KEY = "homeace.scheduleEditScope";

function week(): HaScheduleWeek {
  const morning = { from: "06:00:00", to: "08:00:00", data: COMFORT };
  return {
    ...emptyWeek(),
    monday: [morning],
    tuesday: [morning],
    friday: [{ from: "16:30:00", to: "24:00:00", data: COMFORT }],
    saturday: [{ from: "00:00:00", to: "01:00:00", data: COMFORT }],
  };
}

class NoResize {
  observe(): void {}
  disconnect(): void {}
}

function show(modelValue = week()) {
  return mount(ScheduleEditor, {
    props: { modelValue, timeZone: "Europe/Berlin", isInDetail: true },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

/** The week the editor wrote back last. */
function lastWeek(wrapper: ReturnType<typeof show>): HaScheduleWeek | undefined {
  const writes = wrapper.emitted("update:modelValue") ?? [];
  return writes.at(-1)?.[0] as HaScheduleWeek | undefined;
}

async function choose(wrapper: ReturnType<typeof show>, title: string): Promise<void> {
  const block = wrapper
    .findAll("[data-timeline-item]")
    .find((item) => item.attributes("title")?.startsWith(title));
  if (!block) throw new Error(`No block ${title}`);
  await block.trigger("focus");
}

describe("ScheduleEditor (dummy v82)", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    vi.stubGlobal("ResizeObserver", NoResize);
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("draws one row per day and writes nothing back while nothing changes", async () => {
    const wrapper = show();
    await flushPromises();

    expect(wrapper.findAll(".timeline__day").map((day) => day.text())).toEqual([
      "Mo",
      "Di",
      "Mi",
      "Do",
      "Fr",
      "Sa",
      "So",
    ]);
    // The block over midnight: one item in two rows, the anchor only at its ends
    expect(wrapper.findAll('[title^="Fr 16:30 – Sa 01:00"]')).toHaveLength(2);
    expect(wrapper.emitted("update:modelValue")).toBeUndefined();
    expect(wrapper.find(".schedule-editor__legend").text()).toContain("mode: Comfort");
  });

  it("shows the chosen block's days and times; a typed Von moves the whole group", async () => {
    const wrapper = show();
    await choose(wrapper, "Mo 06:00–08:00");

    expect(wrapper.find("[data-schedule-panel] h4").text()).toBe("Block");
    expect(
      wrapper.findAll("[data-schedule-day]").map((day) => day.attributes("aria-pressed")),
    ).toEqual(["true", "true", "false", "false", "false", "false", "false"]);

    const from = wrapper.find('[data-schedule-time="start"]');
    await from.setValue("6:30");
    await from.trigger("change");

    expect(lastWeek(wrapper)?.monday).toEqual([
      { from: "06:30:00", to: "08:00:00", data: COMFORT },
    ]);
    expect(lastWeek(wrapper)?.tuesday).toEqual([
      { from: "06:30:00", to: "08:00:00", data: COMFORT },
    ]);
  });

  it("keeps „Nur …“ after a reload (kept preference, scope user)", async () => {
    const first = show();
    await choose(first, "Mo 06:00–08:00");
    const only = first.findAll('[role="radio"]').find((item) => item.text() === "Nur Mo");
    await only?.trigger("click");
    await flushPromises();
    first.unmount();

    expect(localStorage.getItem(SCOPE_KEY)).toBe("one");

    setActivePinia(createPinia());
    const second = show();
    await choose(second, "Di 06:00–08:00");
    const chosen = second.find('[role="radio"][aria-checked="true"]');
    expect(chosen.text()).toBe("Nur Di");

    // Only Tuesday moves now
    await second.find('[data-timeline-item][aria-pressed="true"]').trigger("keydown", {
      key: "ArrowRight",
    });
    expect(lastWeek(second)?.tuesday).toEqual([
      { from: "06:15:00", to: "08:15:00", data: COMFORT },
    ]);
    expect(lastWeek(second)?.monday).toEqual(week().monday);
  });

  it("deletes with the Del key and says the schedule is off without blocks", async () => {
    const wrapper = show({ ...emptyWeek(), monday: [{ from: "06:00:00", to: "07:00:00" }] });
    await choose(wrapper, "Mo 06:00–07:00");
    await wrapper.find('[data-timeline-item][aria-pressed="true"]').trigger("keydown", {
      key: "Delete",
    });

    expect(lastWeek(wrapper)).toEqual(emptyWeek());
    expect(wrapper.find("[data-schedule-state]").text()).toBe("Kein Block eingetragen: immer aus.");
  });

  it("adds an extra „modus“ and puts the cursor into its value", async () => {
    const wrapper = show({ ...emptyWeek(), monday: [{ from: "06:00:00", to: "07:00:00" }] });
    await choose(wrapper, "Mo 06:00–07:00");
    await wrapper.find("[data-schedule-extra-add]").trigger("click");
    await flushPromises();

    expect(lastWeek(wrapper)?.monday).toEqual([
      { from: "06:00:00", to: "07:00:00", data: { modus: "" } },
    ]);
    expect(document.activeElement?.getAttribute("data-schedule-extra-value")).toBe("modus");
  });

  it("takes a new week from outside (Verwerfen) and forgets the choice", async () => {
    const wrapper = show();
    await choose(wrapper, "Mo 06:00–08:00");
    await wrapper.setProps({ modelValue: emptyWeek() });

    expect(wrapper.find("[data-schedule-panel] h4").text()).toBe("Zeitplan");
    expect(wrapper.findAll("[data-timeline-item]")).toHaveLength(0);
  });
});
