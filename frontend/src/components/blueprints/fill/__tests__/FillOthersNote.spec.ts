// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";

import FillOthersNote from "../FillOthersNote.vue";

const field = (options: Record<string, unknown>) =>
  ({
    key: "k",
    name: "K",
    description: "",
    selector: { kind: "entity", options },
    field: "thing",
    role: "required",
    section: null,
  }) as unknown as Ingredient;

const textOf = (ingredient: Ingredient) =>
  mount(FillOthersNote, {
    props: { ingredient },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  })
    .get("[data-fill-others-why]")
    .text();

describe("FillOthersNote (0.17-Fund 44)", () => {
  it("names what is asked for, in the singular for one field", () => {
    expect(textOf(field({ filter: { domain: "binary_sensor", device_class: "motion" } }))).toBe(
      "Gesucht ist ein Bewegungsmelder. Diese hier führt Home Assistant nicht so, auswählen geht trotzdem.",
    );
  });

  it("and in the plural for a field of several", () => {
    expect(textOf(field({ multiple: true, filter: { domain: "light" } }))).toBe(
      "Gesucht sind Lampen. Diese hier führt Home Assistant nicht so, auswählen geht trotzdem.",
    );
  });
});
