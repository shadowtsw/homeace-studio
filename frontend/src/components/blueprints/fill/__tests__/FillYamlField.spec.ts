// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { checkYamlValue } from "@/services/blueprintsService";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";

import FillYamlField from "../FillYamlField.vue";

vi.mock("@/services/blueprintsService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    checkYamlValue: vi.fn<typeof checkYamlValue>(),
  };
});

/** The editor as a plain field: these tests are about the checking, not about CodeMirror. */
const PlainEditor = defineComponent({
  props: { modelValue: { type: String, required: true } },
  emits: ["update:modelValue"],
  setup(props, { emit }) {
    return () =>
      h("textarea", {
        value: props.modelValue,
        onInput: (event: Event) =>
          emit("update:modelValue", (event.target as HTMLTextAreaElement).value),
      });
  },
});

const schedule = {
  key: "schedule",
  name: "Zeitplan",
  description: "",
  selector: { kind: "object", options: {} },
  field: "yaml",
  role: "optional",
  section: null,
  default: null,
} as unknown as Ingredient;

function setup(value: unknown) {
  const fill = useBlueprintFillStore();
  fill.fill = {
    target: { domain: "automation", path: "homeace/heat.yaml" },
    recipe: { ingredients: [schedule], sections: [], flow: {} } as unknown as Recipe,
    blueprintName: "Heizung",
    name: "Heizung",
    categoryPath: "",
    areaId: null,
    labelIds: [],
    isOn: true,
    values: value === undefined ? {} : { schedule: value },
    suggested: [],
    marked: "schedule",
  } as never;
  const wrapper = mount(FillYamlField, {
    props: { ingredient: schedule, value },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { CodeEditor: PlainEditor },
    },
  });
  return { wrapper, fill };
}

describe("FillYamlField (0.17 point 6)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(checkYamlValue).mockReset();
  });

  it("shows a stored value as YAML", () => {
    const { wrapper } = setup({ monday: ["06:00", "22:00"] });
    expect((wrapper.get("textarea").element as HTMLTextAreaElement).value).toContain("monday:");
  });

  it("takes what the backend read as the value, never parsing it itself", async () => {
    vi.mocked(checkYamlValue).mockResolvedValue({ isOk: true, value: { boost: true } });
    const { wrapper, fill } = setup(undefined);

    await wrapper.get("textarea").setValue("boost: yes");
    expect(fill.yamlOpen).toEqual(["schedule"]);
    await vi.runAllTimersAsync();
    await flushPromises();

    expect(checkYamlValue).toHaveBeenCalledWith("boost: yes");
    expect(fill.fill?.values).toEqual({ schedule: { boost: true } });
    expect(fill.yamlOpen).toEqual([]);
  });

  it("keeps the value and holds saving back when the backend refuses, naming the line", async () => {
    vi.mocked(checkYamlValue).mockResolvedValue({
      isOk: false,
      problems: [{ code: "unreadable", path: "", params: { line: 2, column: 3 } }],
    });
    const { wrapper, fill } = setup({ a: 1 });

    await wrapper.get("textarea").setValue("a: 1\nb: [");
    await vi.runAllTimersAsync();
    await flushPromises();

    expect(fill.fill?.values).toEqual({ schedule: { a: 1 } });
    expect(fill.yamlOpen).toEqual(["schedule"]);
    expect(wrapper.get("[data-fill-yaml-note]").text()).toBe(
      "Zeile 2: Das ist kein lesbares YAML.",
    );
  });

  it("asks only once for quick typing and takes only the newest answer", async () => {
    vi.mocked(checkYamlValue).mockResolvedValue({ isOk: true, value: 3 });
    const { wrapper } = setup(undefined);

    await wrapper.get("textarea").setValue("1");
    await wrapper.get("textarea").setValue("12");
    await wrapper.get("textarea").setValue("123");
    await vi.runAllTimersAsync();

    expect(checkYamlValue).toHaveBeenCalledTimes(1);
    expect(checkYamlValue).toHaveBeenCalledWith("123");
  });

  it("takes an emptied field as no value without asking", async () => {
    const { wrapper, fill } = setup({ a: 1 });

    await wrapper.get("textarea").setValue("  ");
    await vi.runAllTimersAsync();

    expect(checkYamlValue).not.toHaveBeenCalled();
    expect(fill.fill?.values).toEqual({});
    expect(fill.yamlOpen).toEqual([]);
  });
});
