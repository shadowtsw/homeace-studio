// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import RenameReferenceList from "../RenameReferenceList.vue";

// 0.18, Fund 201: HomeAce does not rewrite formulas, and a formula is in no automations.yaml
it("RenameReferenceList leaves the formula of a template helper to the user, and says so", () => {
  setActivePinia(createPinia());
  const reference = {
    entityId: "binary_sensor.pv_light_notice",
    name: "PV light notice",
    kind: "template",
    count: 1,
    isEditable: false,
  };

  const wrapper = mount(RenameReferenceList, {
    props: { references: [reference], draftCounts: {} },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });

  expect(wrapper.text()).toContain("Template: bitte selbst anpassen");
  expect(wrapper.text()).not.toContain("automations.yaml");
});
