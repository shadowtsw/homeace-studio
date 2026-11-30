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
