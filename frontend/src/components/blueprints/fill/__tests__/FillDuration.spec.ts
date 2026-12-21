// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { durationSeconds } from "@/core/blueprints/form/durationValue";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { splitDuration, MS } from "@/utils/flow/duration";

import FillValue from "../FillValue.vue";

// jsdom lays nothing out, so it watches neither sizes nor media
window.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const ingredient = (options: Record<string, unknown> = {}, extra: Partial<Ingredient> = {}) =>
  ({
    key: "wait",
    name: "Wartezeit",
    description: "",
    selector: { kind: "duration", options },
    field: "duration",
    role: "optional",
    section: null,
    ...extra,
  }) as unknown as Ingredient;

function mountTile(value: unknown, own: Ingredient = ingredient()) {
  const wrapper = mount(FillValue, {
    props: { ingredient: own, value, names: {} },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });
  const sent = () => (wrapper.emitted("update") ?? []).map(([next]) => next);
  return {
    wrapper,
    sent,
    chip: () => wrapper.find("[data-fill-duration]"),
    open: () => wrapper.get("[data-fill-duration]").trigger("click"),
    fields: () =>
      wrapper
        .findAll<HTMLInputElement>(".chip-editor__duration input")
        .map((item) => Number(item.element.value)),
    setField: (index: number, text: string) =>
      wrapper.findAll(".chip-editor__duration input")[index]?.setValue(text),
    apply: () => wrapper.get(".chip-editor .btn--primary").trigger("click"),
  };
}

describe("a duration in a blueprint tile has the fields of the flow (0.17.3, Fund 76)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("reads a stored „00:05“ as HA does, five minutes, in words like the chip in the flow", () => {
    expect(mountTile("00:05").chip().text()).toBe("5 min");
    expect(mountTile({ hours: 1, minutes: 30, seconds: 0 }).chip().text()).toBe("1 h 30 min");
  });

  it("opens hours, minutes and seconds; five minutes are five minutes, never five seconds", async () => {
    const tile = mountTile(undefined);
    await tile.open();
    expect(tile.fields()).toEqual([0, 0, 0]);
    await tile.setField(1, "5");
    await tile.apply();
    // Typed as „00:05“ into the old text field, this was five seconds
    expect(tile.sent()).toEqual([{ hours: 0, minutes: 5, seconds: 0 }]);
  });

  it("shows a stored value in its fields and writes a change in the form it had", async () => {
    const tile = mountTile("00:05");
    await tile.open();
    expect(tile.fields()).toEqual([0, 5, 0]);
    await tile.setField(1, "6");
    await tile.apply();
    expect(tile.sent()).toEqual(["00:06:00"]);
  });

  it.each([
    ["text h:mm", "00:05"],
    ["text h:mm:ss", "0:05:00"],
    ["seconds as a number", 300],
    ["seconds as text", "300"],
    ["an object with a part as text", { minutes: "5" }],
    ["fractions of a second", "0:00:01.5"],
  ])("looking at %s changes nothing", async (_, value) => {
    const tile = mountTile(value);
    await tile.open();
    await tile.apply();
    expect(tile.sent()).toEqual([]);
    expect(tile.wrapper.find(".chip-editor").exists()).toBe(false);
  });

  it("offers before and after where the selector allows a negative one", async () => {
    const tile = mountTile("-0:30:00", ingredient({ allow_negative: true }));
    expect(tile.chip().text()).toBe("-30 min");
    await tile.open();
    expect(tile.wrapper.findAll(".segmented__item").map((item) => item.text())).toEqual(["+", "−"]);
  });

  it("keeps a formula, or a text HA does not read, as the text it is", () => {
    for (const value of ["{{ states('input_number.wait') }}", "5 min"]) {
      const tile = mountTile(value);
      expect(tile.chip().exists()).toBe(false);
      expect(tile.wrapper.get<HTMLInputElement>("[data-fill-input]").element.value).toBe(value);
    }
  });
});

describe("the fields read every form HA reads as the same length (0.17.3, Fund 76)", () => {
  it.each(["00:05", "-0:30:00", "1:2:3.5", "1e2", " 5 ", "+1.5", 300, { minutes: "5" }])(
    "%j",
    (value) => {
      const parts = splitDuration({ value });
      expect(parts).not.toBeNull();
      const { isNegative, hours, minutes, seconds, milliseconds } = parts!;
      const length = hours * MS.hours + minutes * MS.minutes + seconds * MS.seconds + milliseconds;
      expect((isNegative ? -length : length) / 1000).toBeCloseTo(durationSeconds(value)!, 6);
    },
  );
});
