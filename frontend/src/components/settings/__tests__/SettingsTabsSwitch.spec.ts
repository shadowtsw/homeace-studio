// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { GOOD_TO_KNOW_TOPIC } from "@/constants/settings";
import de from "@/locales/de";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useStudioStore } from "@/stores/studioStore";

import SettingsGeneralTab from "../SettingsGeneralTab.vue";
import SettingsRow from "../SettingsRow.vue";

const A = "automation.a";
const B = "automation.b";
const C = "automation.c";

/** The row "Tabs" of "Allgemein". */
function tabsRow() {
  const page = mount(SettingsGeneralTab, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  const row = page.findAllComponents(SettingsRow).find((item) => item.props("title") === "Tabs");
  if (!row) throw new Error("no row for the tabs");
  return row;
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe('Settings: the switch "Tabs" (0.18)', () => {
  it("is on at first, says where there are no tabs and leads to its topic", () => {
    const row = tabsRow();

    expect(row.get('[role="switch"]').attributes("aria-checked")).toBe("true");
    expect(row.text()).toContain("Halte bis zu 5 Einträge gleichzeitig offen");
    expect(row.text()).toContain("Auf schmalen Bildschirmen gibt es keine Tabs.");
    expect(row.props("moreTopic")).toBe(GOOD_TO_KNOW_TOPIC.tabs);
  });

  it("off: one entry at a time as before; on again: the tabs are back, with what is open now", async () => {
    const studio = useStudioStore();
    const detailTabs = useDetailTabsStore();
    studio.selectEntry(A);
    detailTabs.openMany([B]);
    const toggle = tabsRow().get('[role="switch"]');
    const open = () => detailTabs.tabs.map((tab) => tab.entityId);

    await toggle.trigger("click");
    expect(detailTabs.isLive).toBe(false);
    expect(studio.selectedEntityId).toBe(B);
    studio.selectEntry(C);
    expect(studio.selectedEntityId).toBe(C);

    await toggle.trigger("click");
    expect(detailTabs.isLive).toBe(true);
    expect(open()).toEqual([A, C]);
  });

  it("is kept for the user, so it is still off after a reload", async () => {
    await tabsRow().get('[role="switch"]').trigger("click");

    setActivePinia(createPinia());

    expect(useDetailTabsStore().isLive).toBe(false);
  });
});
