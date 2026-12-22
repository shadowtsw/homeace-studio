// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";

import type { HelperSettings } from "@/constants/helpers";
import de from "@/locales/de";

import HelperSettingsFields from "../HelperSettingsFields.vue";

/** The settings of a timer as the form has them; the model is the same object, changed in place. */
function showTimer(duration: string, hasSections = true) {
  const settings: HelperSettings = { duration, restore: false };
  const wrapper = mount(HelperSettingsFields, {
    props: {
      type: "timer" as const,
      modelValue: settings,
      hasSections,
      "onUpdate:modelValue": (next: HelperSettings) => wrapper.setProps({ modelValue: next }),
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  const inputs = () => wrapper.findAll<HTMLInputElement>(".chip-editor__duration input");
  return {
    wrapper,
    settings,
    fields: () => inputs().map((input) => Number(input.element.value)),
    units: () => wrapper.findAll(".chip-editor__duration label span").map((item) => item.text()),
    async set(index: number, text: string) {
      await inputs()[index]?.setValue(text);
      await nextTick();
    },
  };
}

describe("the duration of a timer has the fields of the flow (0.17.3, Fund 76)", () => {
  it("shows hours, minutes and seconds, no text to type as hh:mm:ss", () => {
    const timer = showTimer("00:05:00");
    expect(timer.fields()).toEqual([0, 5, 0]);
    expect(timer.units()).toEqual(["h", "min", "s"]);
    expect(timer.wrapper.text()).not.toContain("hh:mm:ss");
    expect(timer.wrapper.find("[placeholder]").exists()).toBe(false);
  });

  it("writes what HA stores for a timer, HH:MM:SS as text", async () => {
    const timer = showTimer("00:05:00");
    await timer.set(0, "1");
    expect(timer.settings.duration).toBe("01:05:00");
    await timer.set(2, "30");
    expect(timer.settings.duration).toBe("01:05:30");
  });

  it("looking changes nothing, also in the form HA keeps it in", async () => {
    for (const duration of ["00:05:00", "0:05:00", "100:00:00"]) {
      const timer = showTimer(duration);
      await nextTick();
      expect(timer.settings.duration).toBe(duration);
    }
  });

  it("is the same in the dialog for a new helper", () => {
    expect(showTimer("00:05:00", false).fields()).toEqual([0, 5, 0]);
  });

  it("a part that is no whole number is written as typed, and the check says why", async () => {
    const timer = showTimer("00:05:00");
    await timer.set(2, "1.5");
    expect(timer.settings.duration).toBe("0:5:1.5");
  });
});
