// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { ChipEdit, EntityOption, ValueEditor } from "@/types/editor";
import { VALUE_WAY, withFormulaWay } from "@/utils/flow/toDisplayFlow/formulaWay";
import type { FlowTexts } from "@/utils/flow/toDisplayFlow";

import ChipEditorPopover from "../ChipEditorPopover.vue";

vi.mock("@/services/templatesService", () => ({
  renderTemplate: vi.fn<() => Promise<unknown>>(() =>
    Promise.resolve({ result: 1, entities: [], watchesAll: false }),
  ),
}));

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

/** The code editor as a plain field: these tests are about the window around it. */
const PlainEditor = defineComponent({
  props: { modelValue: { type: String, required: true } },
  emits: ["update:modelValue"],
  setup(props, { emit, expose }) {
    expose({ insertAtCursor: () => undefined, focus: () => undefined });
    return () =>
      h("textarea", {
        class: "code",
        value: props.modelValue,
        onInput: (event: Event) =>
          emit("update:modelValue", (event.target as HTMLTextAreaElement).value),
      });
  },
});

const FORMULA = "{% if x %}\n{{ states('sensor.a') | float(0) }}\n{% endif %}";
const NUMBER: ValueEditor = { type: "number", min: 0, max: 100 };
const TEXT: ValueEditor = { type: "text", isMultiline: false };
const CHOICE: ValueEditor = {
  type: "choice",
  options: ["a", "b"].map((value) => ({ value, label: value })),
  isMultiple: false,
};
const LIMITED: ValueEditor = { type: "number", limitsOf: { entityIds: ["number.heating"] } };
const HEATING = {
  entityId: "number.heating",
  name: "Heizung",
  domain: "number",
  unit: "°C",
  options: null,
  limits: { min: 5, max: 30.5, step: 0.5 },
} as unknown as EntityOption;

function setup(fixed: ValueEditor, value: unknown, extra: Partial<ChipEdit> = {}) {
  const pinia = createPinia();
  setActivePinia(pinia);
  useLookupsStore().entities = [HEATING];
  const isFormula = typeof value === "string" && value.includes("{");
  const own: ChipEdit = {
    path: ["actions", 0, "data", "x"],
    title: "X",
    value,
    editor: isFormula ? { type: "template" } : fixed,
    isRemovable: false,
    isSent: true,
    ...extra,
  };
  const edit = withFormulaWay({
    edit: own,
    fixed,
    texts: { variants: de.flow.variants } as unknown as FlowTexts,
  });
  const wrapper = mount(ChipEditorPopover, {
    props: {
      edit,
      anchor: document.body,
      isTechnicalDetailsVisible: false,
      usedIds: [],
      areaId: null,
    },
    global: {
      plugins: [pinia, createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true, CodeEditor: PlainEditor },
    },
  });
  const SIDES = { fixed: "Fester Wert", formula: "Helfer oder Formel" };

  return {
    wrapper,
    side: () => wrapper.get(".segmented__item.is-on").text(),
    turnTo: (side: keyof typeof SIDES) =>
      wrapper
        .findAll(".segmented__item")
        .find((item) => item.text() === SIDES[side])
        ?.trigger("click"),
    field: () => wrapper.get<HTMLInputElement>("[data-chip-input]"),
    formula: () => wrapper.get<HTMLTextAreaElement>(".code"),
    apply: () => wrapper.get(".btn--primary").trigger("click"),
    sent: () => wrapper.emitted("apply")?.map(([sent]) => sent) ?? [],
    isClosed: () => wrapper.emitted("close") !== undefined,
    limitsNote: () => wrapper.get("[data-limits-note]").text(),
  };
}

describe("the switch „Fester Wert · Helfer oder Formel“ in the value window (0.18)", () => {
  it.each([
    ["a number", NUMBER, 50],
    ["a number written as text", LIMITED, "21.50"],
    ["a text", TEXT, "21"],
    ["a formula", NUMBER, FORMULA],
  ])(
    "opening and applying %s changes nothing, also after switching there and back",
    async (...row) => {
      const [, editor, value] = row;
      const { turnTo, side, apply, sent, isClosed } = setup(editor, value);
      const start = side() === "Fester Wert" ? VALUE_WAY.fixed : VALUE_WAY.formula;

      await turnTo(start === "fixed" ? "formula" : "fixed");
      await turnTo(start);
      await apply();

      expect(sent()).toEqual([]);
      expect(isClosed()).toBe(true);
    },
  );

  it("keeps what is typed on each side, never one in the field of the other", async () => {
    const { turnTo, field, formula } = setup(NUMBER, 50);

    await field().setValue("60");
    await turnTo("formula");
    expect(formula().element.value).toBe("");
    await formula().setValue("{{ 7 }}");
    await turnTo("fixed");
    expect(field().element.value).toBe("60");
    await turnTo("formula");
    expect(formula().element.value).toBe("{{ 7 }}");
  });

  it("sends the formula as written, and a fixed value in its kind", async () => {
    const toFormula = setup(NUMBER, 50);
    await toFormula.turnTo("formula");
    await toFormula.formula().setValue(FORMULA);
    await toFormula.apply();
    expect(toFormula.sent()).toEqual([FORMULA]);

    const toNumber = setup(NUMBER, FORMULA);
    await toNumber.turnTo("fixed");
    expect(toNumber.field().element.value).toBe("");
    await toNumber.field().setValue("60");
    await toNumber.apply();
    expect(toNumber.sent()).toEqual([60]);
  });

  it.each([true, false])(
    "an empty other side leaves the value (removable: %s)",
    async (isRemovable) => {
      const { turnTo, apply, sent, isClosed } = setup(NUMBER, 50, { isRemovable });

      await turnTo("formula");
      await apply();

      expect(sent()).toEqual([]);
      expect(isClosed()).toBe(true);
    },
  );

  it("a choice is taken with one click, also in place of a formula", async () => {
    const { wrapper, turnTo, sent } = setup(CHOICE, FORMULA);

    await turnTo("fixed");
    await wrapper.findAll(".choice-list__item")[1]?.trigger("click");

    expect(sent()).toEqual(["b"]);
  });

  it("a number typed in place of a formula stays one where HA describes no field", async () => {
    const typed = async (text: string, extra: Partial<ChipEdit>) => {
      const { turnTo, field, apply, sent } = setup(TEXT, FORMULA, extra);
      await turnTo("fixed");
      await field().setValue(text);
      await apply();
      return sent();
    };

    expect(await typed("50", { isUndescribed: true })).toEqual([50]);
    expect(await typed("+491701234567", { isUndescribed: true })).toEqual(["+491701234567"]);
    expect(await typed("007", { isUndescribed: true })).toEqual(["007"]);
    expect(await typed("50", {})).toEqual(["50"]);
  });

  it("puts the cursor into the field of the fixed value", async () => {
    const { wrapper, turnTo, field } = setup(NUMBER, FORMULA);
    document.body.append(wrapper.element);

    await turnTo("fixed");
    await flushPromises();

    expect(document.activeElement).toBe(field().element);
    wrapper.unmount();
  });

  it("has the size of the formula window on both sides", async () => {
    const { wrapper, turnTo } = setup(NUMBER, 50);
    const look = () => {
      const window = wrapper.get(".chip-editor");
      return [window.classes("chip-editor--formula"), window.attributes("style")];
    };
    const before = look();

    expect(before[0]).toBe(true);
    await turnTo("formula");
    expect(look()).toEqual(before);
  });
});

describe("the bounds of a number that goes to an entity (0.18, Fund 88)", () => {
  it("come from the entity, with its unit and step", async () => {
    const { field, wrapper } = setup(LIMITED, 21);
    await flushPromises();

    expect(field().attributes()).toMatchObject({ min: "5", max: "30.5", step: "0.5" });
    expect(wrapper.get(".chip-editor__unit").text()).toBe("°C");
  });

  it("a number outside is said and still taken; the line has its room before", async () => {
    const { field, limitsNote, apply, sent } = setup(LIMITED, 21);

    expect(limitsNote()).toBe("");
    await field().setValue("45");
    expect(limitsNote()).toBe("Heizung nimmt nur Werte von 5 bis 30,5.");
    await apply();

    expect(sent()).toEqual([45]);
  });

  it("a number written as text becomes one when it is changed", async () => {
    const { field, apply, sent } = setup(LIMITED, "21.5");

    expect(field().element.value).toBe("21.5");
    await field().setValue("22.5");
    await apply();

    expect(sent()).toEqual([22.5]);
  });

  it("other numbers have no such line", () => {
    expect(setup(NUMBER, 21).wrapper.find("[data-limits-note]").exists()).toBe(false);
  });
});
