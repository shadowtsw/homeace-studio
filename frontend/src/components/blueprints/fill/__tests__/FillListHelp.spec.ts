// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";

import FillListHelp from "../FillListHelp.vue";

const motion = {
  key: "motion",
  name: "Melder",
  description: "Der Melder, der das Licht einschaltet.",
  selector: {
    kind: "entity",
    options: { filter: { domain: "binary_sensor", device_class: "motion" } },
  },
  field: "thing",
  role: "required",
  section: null,
} as unknown as Ingredient;

const mountHelp = (groupsFit?: boolean) =>
  mount(FillListHelp, {
    props: { ingredient: motion, ...(groupsFit === undefined ? {} : { groupsFit }) },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });

describe("FillListHelp: groups in the list because of their members (0.17.3)", () => {
  it("says that groups are listed when all their members fit, and that HA does not offer them", () => {
    const wrapper = mountHelp(true);

    expect(wrapper.get("[data-fill-groups-fit]").text()).toBe(
      "Gruppen stehen dabei, wenn alle ihre Mitglieder passen. Home Assistant selbst bietet sie hier nicht an.",
    );
    // The description stays above it
    expect(wrapper.text()).toContain("Der Melder, der das Licht einschaltet.");
  });

  it("says nothing without such a group", () => {
    expect(mountHelp(false).find("[data-fill-groups-fit]").exists()).toBe(false);
    expect(mountHelp().find("[data-fill-groups-fit]").exists()).toBe(false);
  });
});
