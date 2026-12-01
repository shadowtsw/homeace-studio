// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { ChipEdit, ValueEditor } from "@/types/editor";

import ChipEditorPopover from "../ChipEditorPopover.vue";

// jsdom lays nothing out, so it watches neither sizes nor media
window.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
window.matchMedia = (query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaQueryList;

const TEXT: ValueEditor = { type: "text", isMultiline: false };
const WEEKDAYS: ValueEditor = {
  type: "choice",
  options: ["mon", "tue", "wed"].map((value) => ({ value, label: value })),
  isMultiple: true,
};

const OFFSET: ValueEditor = { type: "duration", sign: "offset", hasDays: true };
const NO_OFFSET = { days: 0, hours: 0, minutes: 0, seconds: 0 };

type SetupOptions = Partial<ChipEdit> & { editor: ValueEditor };

function setup(options: SetupOptions) {
  const edit: ChipEdit = {
    path: ["x"],
    title: "X",
    value: undefined,
    isRemovable: true,
    ...options,
  };
  const wrapper = mount(ChipEditorPopover, {
    props: {
      edit,
      anchor: document.body,
      isTechnicalDetailsVisible: false,
      usedIds: [],
      areaId: null,
    },
    global: {
      plugins: [
        createPinia(),
        createI18n({ legacy: false, locale: "de", missingWarn: false, fallbackWarn: false }),
      ],
      stubs: { teleport: true },
    },
  });

  return {
    wrapper,
    input: () => wrapper.get("input, textarea"),
    apply: () => wrapper.get(".btn--primary").trigger("click"),
    /** What the typed fields show, from left to right. */
    fields: () =>
      wrapper
        .findAll<HTMLInputElement>(".chip-editor__duration input")
        .map((item) => Number(item.element.value)),
    setField: (index: number, value: string) =>
      wrapper.findAll(".chip-editor__duration input")[index]?.setValue(value),
    /** One of a few, e.g. "Vorher"; its text is the key, there are no messages here. */
    choose: (text: string) =>
      wrapper
        .findAll(".segmented__item")
        .find((item) => item.text() === text)
        ?.trigger("click"),
    chosen: () => wrapper.find(".segmented__item.is-on").text(),
    /** What was sent: nothing, or the new value. */
    sent: () => wrapper.emitted("apply")?.map(([value]) => value) ?? [],
    isClosed: () => wrapper.emitted("close") !== undefined,
  };
}

describe("ChipEditorPopover", () => {
  it.each([
    ["a number in a text field", { editor: TEXT, value: 5 }],
    ["yes/no in a text field", { editor: TEXT, value: true }],
    ["several lines", { editor: TEXT, value: "a\nb" }],
    ["a duration as text", { editor: { type: "duration" }, value: "00:05" }],
    ["a duration as seconds", { editor: { type: "duration" }, value: 90 }],
    ["a duration with one part", { editor: { type: "duration" }, value: { minutes: 90 } }],
    ["a number", { editor: { type: "number" }, value: 1.5 }],
    ["one weekday as text", { editor: WEEKDAYS, value: "mon" }],
    ["a value that is null", { editor: { type: "number" }, value: null }],
  ] satisfies [string, SetupOptions][])(
    "changes nothing when nothing was changed: %s",
    async (_, options) => {
      const { apply, sent, isClosed } = setup(options);

      await apply();

      expect(sent()).toEqual([]);
      expect(isClosed()).toBe(true);
    },
  );

  it("keeps a number a number and yes/no yes/no when they are changed", async () => {
    const count = setup({ editor: TEXT, value: 5 });
    await count.input().setValue("6");
    await count.apply();
    expect(count.sent()).toEqual([6]);

    const flag = setup({ editor: TEXT, value: true });
    await flag.input().setValue("false");
    await flag.apply();
    expect(flag.sent()).toEqual([false]);
  });

  it("keeps the line breaks of a text with several lines", async () => {
    const { input, apply, sent } = setup({ editor: TEXT, value: "eins\nzwei\n" });

    expect(input().element.tagName).toBe("TEXTAREA");
    await input().setValue((input().element as HTMLTextAreaElement).value + "drei");
    await apply();

    expect(sent()).toEqual(["eins\nzwei\ndrei"]);
  });

  it("writes a changed duration in the form it had", async () => {
    const { wrapper, apply, sent } = setup({ editor: { type: "duration" }, value: "00:05:00" });

    await wrapper.findAll("input")[1]?.setValue("6");
    await apply();

    expect(sent()).toEqual(["00:06:00"]);
  });

  it("applies a duration of zero that is not set yet", async () => {
    const { apply, sent } = setup({ editor: { type: "duration" }, value: undefined });

    await apply();

    expect(sent()).toEqual([{ hours: 0, minutes: 0, seconds: 0 }]);
  });

  it("starts with what HA takes, and leaves the field alone when nothing was changed", async () => {
    const options = { value: undefined, fallback: "00:05:00", isRemovable: false };
    const same = setup({ ...options, editor: { type: "duration" } });

    expect(same.fields()).toEqual([0, 5, 0]);
    await same.apply();
    expect(same.sent()).toEqual([]);
    expect(same.isClosed()).toBe(true);

    const other = setup({ ...options, editor: { type: "duration" } });
    await other.setField(1, "6");
    await other.apply();
    expect(other.sent()).toEqual([{ hours: 0, minutes: 6, seconds: 0 }]);
  });

  it("shows the option HA takes as chosen; choosing it again changes nothing", async () => {
    const { wrapper, sent, isClosed } = setup({
      editor: { ...WEEKDAYS, isMultiple: false },
      value: undefined,
      fallback: "tue",
      isRemovable: false,
    });
    const item = (name: string) =>
      wrapper.findAll(".choice-list__item").find((option) => option.text() === name);

    expect(item("tue")?.attributes("aria-selected")).toBe("true");
    await item("tue")?.trigger("click");
    expect(sent()).toEqual([]);
    expect(isClosed()).toBe(true);

    await item("wed")?.trigger("click");
    expect(sent()).toEqual(["wed"]);
  });

  it("changes nothing about an offset nobody touched, however it is written", async () => {
    for (const value of ["-00:30:00", { minutes: -30 }, -1800, { days: 1 }, NO_OFFSET]) {
      const { apply, sent, isClosed } = setup({ editor: OFFSET, value });

      await apply();

      expect(sent()).toEqual([]);
      expect(isClosed()).toBe(true);
    }
  });

  it("turns before into after and back, in the form the offset had", async () => {
    const before = setup({ editor: OFFSET, value: "-00:30:00" });
    expect(before.chosen()).toBe("flow.offset.before");
    expect(before.fields()).toEqual([0, 0, 30, 0]);
    await before.choose("flow.offset.after");
    await before.apply();
    expect(before.sent()).toEqual(["00:30:00"]);

    const more = setup({ editor: OFFSET, value: { minutes: -30 } });
    await more.setField(1, "1");
    await more.apply();
    expect(more.sent()).toEqual([{ days: 0, hours: -1, minutes: -30, seconds: 0 }]);

    const days = setup({ editor: OFFSET, value: { hours: 26 } });
    expect(days.chosen()).toBe("flow.offset.after");
    expect(days.fields()).toEqual([1, 2, 0, 0]);
  });

  it("takes an offset away, and gives one to a field at HA's default", async () => {
    const none = setup({ editor: OFFSET, value: "-00:30:00" });
    await none.choose("flow.offset.none");
    const inputs = none.wrapper.findAll(".chip-editor__duration input");
    expect(inputs.every((input) => input.attributes("disabled") !== undefined)).toBe(true);
    await none.apply();
    expect(none.sent()).toEqual(["00:00:00"]);

    const unset = { editor: OFFSET, value: undefined, fallback: NO_OFFSET, isRemovable: false };
    const same = setup(unset);
    expect(same.chosen()).toBe("flow.offset.none");
    await same.apply();
    expect(same.sent()).toEqual([]);

    const given = setup(unset);
    await given.choose("flow.offset.before");
    await given.setField(2, "30");
    await given.apply();
    expect(given.sent()).toEqual([{ days: 0, hours: 0, minutes: -30, seconds: 0 }]);
  });

  it("starts with before for an offset that is added", () => {
    const { chosen, fields } = setup({ editor: { type: "duration", sign: "offset" } });

    expect(chosen()).toBe("flow.offset.before");
    expect(fields()).toEqual([0, 0, 0]);
  });

  it("takes plus and minus where a value may be negative", async () => {
    const editor: ValueEditor = { type: "duration", sign: "signed" };
    const minus = setup({ editor, value: 60 });
    expect(minus.chosen()).toBe("+");
    await minus.choose("−");
    await minus.apply();
    expect(minus.sent()).toEqual([-60]);

    const plus = setup({ editor, value: "-00:01:00" });
    expect(plus.chosen()).toBe("−");
    await plus.choose("+");
    await plus.apply();
    expect(plus.sent()).toEqual(["00:01:00"]);
  });

  it("keeps the order of a list whose entries went off and on again", async () => {
    const { wrapper, apply, sent, isClosed } = setup({ editor: WEEKDAYS, value: ["mon", "wed"] });
    const item = (name: string) =>
      wrapper.findAll(".choice-list__item").find((option) => option.text() === name);

    await item("mon")?.trigger("click");
    await item("mon")?.trigger("click");
    await apply();

    expect(sent()).toEqual([]);
    expect(isClosed()).toBe(true);
  });

  it("only closes when the chosen option is chosen again", async () => {
    const { wrapper, sent, isClosed } = setup({
      editor: { ...WEEKDAYS, isMultiple: false },
      value: "tue",
    });
    const item = (name: string) =>
      wrapper.findAll(".choice-list__item").find((option) => option.text() === name);

    await item("tue")?.trigger("click");
    expect(sent()).toEqual([]);
    expect(isClosed()).toBe(true);

    await item("wed")?.trigger("click");
    expect(sent()).toEqual(["wed"]);
  });

  it("removes an optional value that was emptied and keeps a required one", async () => {
    const optional = setup({ editor: TEXT, value: "x" });
    await optional.input().setValue("");
    await optional.apply();
    expect(optional.sent()).toEqual([undefined]);

    const required = setup({ editor: TEXT, value: "x", isRemovable: false });
    await required.input().setValue("");
    await required.apply();
    expect(required.sent()).toEqual([]);
    expect(required.isClosed()).toBe(true);
  });
});
