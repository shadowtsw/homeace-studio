// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { fetchDeviceWords } from "@/services/editorService";
import type { DeviceWords } from "@/types/editor";

import RecipeView from "../RecipeView.vue";

vi.mock("@/services/editorService", async (original) => {
  const actual = await original<object>();

  return {
    ...actual,
    fetchCatalog: vi.fn<() => Promise<never>>(() => new Promise(() => {})),
    fetchDeviceWords: vi.fn<() => Promise<DeviceWords>>(),
  };
});

const ingredient = (key: string, kind: string, field = kind) =>
  ({
    key,
    name: key === "lamp" ? "Floor lamp" : "Danach",
    description: "",
    selector: { kind, options: {} },
    field,
    role: "required",
    section: null,
  }) as unknown as Ingredient;

/** "Floor lamp follows …" made into a blueprint: the device is fixed, the entity an ingredient. */
const recipe = {
  domain: "automation",
  ingredients: [ingredient("lamp", "entity"), ingredient("after", "action", "slot")],
  sections: [],
  flow: {
    triggers: [{ trigger: "state", entity_id: "light.ceiling", to: "on" }],
    conditions: [
      {
        condition: "device",
        device_id: "dev_floor",
        domain: "light",
        entity_id: { "!input": "lamp" },
        type: "is_off",
      },
    ],
    actions: [{ "!input": "after" }],
  },
} as unknown as Recipe;

/** Steps taken over from an automation into the place: a device action of the phone. */
const notify = { device_id: "dev_phone", domain: "mobile_app", type: "notify", message: "Hallo" };

function setup(values?: Record<string, unknown>) {
  return mount(RecipeView, {
    props: {
      recipe,
      flowId: "blueprint:automation:homeace/floor.yaml",
      isTechnicalDetailsVisible: false,
      ...(values ? { values, isFilling: true } : {}),
    },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("HA's words of device blocks in a blueprint opened directly (0.17 Demo-Fund 3)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchDeviceWords).mockReset();
    vi.mocked(fetchDeviceWords).mockImplementation(({ domains }) =>
      Promise.resolve(
        Object.fromEntries(
          domains.map((domain): [string, Record<string, string>] => [
            domain,
            domain === "light"
              ? { "condition_type.is_off": "Wenn {entity_name} ausgeschaltet ist" }
              : { "action_type.notify": "Eine Benachrichtigung senden" },
          ]),
        ),
      ),
    );
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("loads them itself and shows HA's sentence, not the raw type", async () => {
    const wrapper = setup();
    await flushPromises();

    // The settings' language (the store starts in English here); the device behind `!input` counts
    expect(fetchDeviceWords).toHaveBeenCalledWith(expect.objectContaining({ domains: ["light"] }));
    const condition = wrapper.findAll(".flow-block").find((block) => block.text().includes("Wenn"));
    expect(condition?.text()).toContain("Wenn Floor lamp ausgeschaltet ist");
    expect(wrapper.text()).not.toContain("is_off");
  });

  it("also when the device itself is an ingredient (older own blueprints)", async () => {
    const conditions = recipe.flow.conditions as object[];
    const asIngredient = {
      ...recipe,
      flow: { ...recipe.flow, conditions: [{ ...conditions[0], device_id: { "!input": "lamp" } }] },
    } as unknown as Recipe;
    mount(RecipeView, {
      props: { recipe: asIngredient, flowId: "x", isTechnicalDetailsVisible: false },
      attachTo: document.body,
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });
    await flushPromises();

    expect(fetchDeviceWords).toHaveBeenCalledWith(expect.objectContaining({ domains: ["light"] }));
  });

  it("loads them for device steps in a place too", async () => {
    const wrapper = setup({ lamp: "light.floor", after: [notify] });
    await flushPromises();

    const asked = vi.mocked(fetchDeviceWords).mock.calls.flatMap(([options]) => options.domains);
    expect(asked).toEqual(expect.arrayContaining(["light", "mobile_app"]));
    expect(wrapper.get("[data-slot-lane]").text()).toContain("Eine Benachrichtigung senden");
  });
});
