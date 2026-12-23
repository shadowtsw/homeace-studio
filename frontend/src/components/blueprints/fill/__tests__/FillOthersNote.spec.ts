// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";

import FillOthersNote from "../FillOthersNote.vue";

const field = (options: Record<string, unknown>, kind = "entity") =>
  ({
    key: "k",
    name: "K",
    description: "",
    selector: { kind, options },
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

  it("leaves out what is asked for where only „Gerät“ or „Entität“ would be left (Session 108, finding 9)", () => {
    const plain = "Diese hier führt Home Assistant nicht als passend, auswählen geht trotzdem.";
    const several = { filter: { domain: ["light", "switch"] } };

    expect(textOf(field({ filter: { integration: "hue" } }, "device"))).toBe(plain);
    expect(textOf(field({ multiple: true, filter: { integration: "hue" } }, "device"))).toBe(plain);
    expect(textOf(field(several))).toBe(plain);
    expect(textOf(field({ ...several, multiple: true }))).toBe(plain);
    expect(textOf(field({ filter: { integration: "hue" } }))).toBe(plain);
    expect(textOf(field({ entity: { domain: "light" } }, "area"))).toBe(plain);
    expect(textOf(field({ entity: { domain: "light" } }, "target"))).toBe(plain);
  });

  it("adds why a group is listed here, only when one is there because of a member (0.17.3)", () => {
    const ingredient = field({ filter: { domain: "binary_sensor", device_class: "motion" } });
    const mountNote = (groupsMisfit?: boolean) =>
      mount(FillOthersNote, {
        props: { ingredient, ...(groupsMisfit === undefined ? {} : { groupsMisfit }) },
        global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
      });

    const withGroup = mountNote(true);
    expect(withGroup.get("[data-fill-others-groups]").text()).toBe(
      "Eine Gruppe steht hier, wenn nicht alle ihre Mitglieder passen.",
    );
    // The reason of the heading stays, the sentence comes after it
    expect(withGroup.get("[data-fill-others-why]").text()).toContain("ein Bewegungsmelder");
    expect(mountNote(false).find("[data-fill-others-groups]").exists()).toBe(false);
    expect(mountNote().find("[data-fill-others-groups]").exists()).toBe(false);
  });
});
