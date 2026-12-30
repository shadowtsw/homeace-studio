// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";
import { useStudioStore } from "@/stores/studioStore";

import BlueprintFillList from "../BlueprintFillList.vue";

function mountFor(field: string, options: Record<string, unknown>) {
  const item = {
    key: "topics",
    name: "Themen",
    description: "",
    selector: { kind: field, options },
    field,
    role: "optional",
    section: null,
    default: null,
  } as unknown as Ingredient;
  useBlueprintFillStore().fill = {
    recipe: {
      domain: "automation",
      ingredients: [item],
      sections: [],
      flow: {},
    } as unknown as Recipe,
    values: {},
    suggested: [],
    marked: "topics",
  } as unknown as BlueprintFill;
  // A folder left of it, which narrows nothing here
  useStudioStore().category = "Haus/Licht";
  return mount(BlueprintFillList, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe("over a choice stands where its values come from (0.18, Fund 204)", () => {
  it.each([
    [{}, "Von der Blueprint vorgegeben, eine möglich"],
    [{ multiple: true }, "Von der Blueprint vorgegeben, mehrere möglich"],
    [
      { multiple: true, custom_value: true },
      "Von der Blueprint vorgegeben, mehrere möglich. Eigene Werte erlaubt sie auch, HomeAce hat dafür noch kein Feld.",
    ],
  ])("%o", (extra, line) => {
    const wrapper = mountFor("select", { options: ["weather", "calendar"], ...extra });

    expect(wrapper.get("h2").text()).toBe("Auswahl");
    expect(wrapper.get(".fill-help__expects").text()).toBe(line);
  });

  it("heads a typed value with „Wert“, not with a folder", () => {
    expect(mountFor("color_rgb", {}).get("h2").text()).toBe("Wert");
  });
});
