// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";

import BlueprintFillList from "../BlueprintFillList.vue";

/**
 * Owner 26.12.: a value of another domain set before stays a ticked row under "Passt eigentlich
 * nicht" with a triangle, a click takes only it out (2a); a search that finds only another domain
 * says so in the grey line under the search (2b).
 */

const motions = {
  key: "motion",
  name: "Melder",
  description: "",
  selector: {
    kind: "entity",
    options: { multiple: true, filter: [{ domain: "binary_sensor", device_class: "motion" }] },
  },
  field: "thing",
  role: "required",
  section: null,
} as unknown as Ingredient;

const entity = (entityId: string, name: string, deviceClass: string | null) => ({
  entityId,
  name,
  shortName: name,
  domain: entityId.split(".")[0],
  state: "on",
  unit: null,
  deviceClass,
  options: null,
  areaId: null,
  categoryPath: null,
  integration: "zha",
  deviceId: null,
});

function setup(values: Record<string, unknown>) {
  const written: unknown[] = [];
  useBlueprintFillStore().setEntrySession({
    recipe: { domain: "automation", ingredients: [motions], sections: [] } as unknown as Recipe,
    values,
    marked: "motion",
    setValue: (_key: string, value: unknown) => written.push(value),
    mark: () => undefined,
    isEntry: true,
    entityId: "automation.door",
  });
  useLookupsStore().entities = [
    entity("binary_sensor.hall", "Flur", "motion"),
    entity("binary_sensor.presence", "Anwesenheit", "presence"),
    entity("sensor.cpu", "CPU Temperature", "temperature"),
  ] as unknown as ReturnType<typeof useLookupsStore>["entities"];
  useStudioStore().category = CATEGORY_FILTER.all;
  const wrapper = mount(BlueprintFillList, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return { wrapper, written };
}

const CPU = '[data-fill-candidate="sensor.cpu"]';

describe("a value of another domain set before (owner 26.12., 2a)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("stays ticked under „Passt eigentlich nicht“ with a triangle and a sentence", async () => {
    const { wrapper } = setup({ motion: ["binary_sensor.hall", "sensor.cpu"] });
    expect(wrapper.find(CPU).exists()).toBe(false);

    await wrapper.get("[data-fill-show-others]").trigger("click");
    const row = wrapper.get(CPU);
    expect(row.attributes("aria-pressed")).toBe("true");
    expect(row.find("[data-fill-other-kind-row]").exists()).toBe(true);
    expect(wrapper.get("[data-fill-others-kept]").text()).toContain("von anderer Art");
    // The same domain of another class has no triangle
    const presence = wrapper.get('[data-fill-candidate="binary_sensor.presence"]');
    expect(presence.find("[data-fill-other-kind-row]").exists()).toBe(false);
  });

  it("a click takes only it out", async () => {
    const { wrapper, written } = setup({ motion: ["binary_sensor.hall", "sensor.cpu"] });
    await wrapper.get("[data-fill-show-others]").trigger("click");
    await wrapper.get(CPU).trigger("click");
    expect(written).toEqual([["binary_sensor.hall"]]);
  });

  it("once out, its row is gone and the search names why", async () => {
    const { wrapper } = setup({ motion: ["binary_sensor.hall"] });
    await wrapper.get("[data-fill-show-others]").trigger("click");
    expect(wrapper.find(CPU).exists()).toBe(false);
    expect(wrapper.find("[data-fill-others-kept]").exists()).toBe(false);

    await wrapper.get("input[type=search]").setValue("cpu");
    expect(wrapper.get("[data-fill-other-kind]").text()).toBe(
      "„CPU Temperature“ ist ein Temperatursensor, gesucht sind Sensoren mit an/aus.",
    );
  });
});

describe("a search that finds only another domain (owner 26.12., 2b)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("has no line while the search is empty or finds what fits", async () => {
    const { wrapper } = setup({});
    expect(wrapper.find("[data-fill-other-kind]").exists()).toBe(false);
    await wrapper.get("input[type=search]").setValue("flur");
    expect(wrapper.find("[data-fill-other-kind]").exists()).toBe(false);
    await wrapper.get("input[type=search]").setValue("cpu");
    expect(wrapper.find("[data-fill-other-kind]").exists()).toBe(true);
  });
});
