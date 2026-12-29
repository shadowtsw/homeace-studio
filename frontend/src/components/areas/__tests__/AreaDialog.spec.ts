// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { Area } from "@/types/entry";

import AreaDialog from "../AreaDialog.vue";

const kitchen: Area = { areaId: "kueche", name: "Küche", icon: null };

function mountDialog({ area, areas }: { area: Area | null; areas: Area[] }) {
  return mount(AreaDialog, {
    props: { area, areas, isBusy: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });
}

function takenText(name: string): string {
  return de.areas.dialog.taken.replace("{name}", name);
}

describe("AreaDialog: „vergeben“ hint", () => {
  it("stays quiet while a new area is saved and its own name is already in the list", async () => {
    const wrapper = mountDialog({ area: null, areas: [kitchen] });

    await wrapper.find("input").setValue("Garten");
    await wrapper.setProps({
      isBusy: true,
      areas: [kitchen, { areaId: "garten", name: "Garten", icon: null }],
    });

    expect(wrapper.text()).not.toContain(takenText("Garten"));
  });

  it("reports a name that another area had when the dialog opened", async () => {
    const wrapper = mountDialog({ area: null, areas: [kitchen] });

    await wrapper.find("input").setValue("Küche");

    expect(wrapper.text()).toContain(takenText("Küche"));
  });

  it("lets the icon of an area change whose name has a tab and a blank at the end in HA", async () => {
    const odd = { ...kitchen, name: `Gar${String.fromCharCode(9)}ten ` };
    const wrapper = mountDialog({ area: odd, areas: [odd] });

    expect(wrapper.text()).not.toContain(de.common.nameCharacters);
    await wrapper.find("[role=radio]:not(.area-dialog__icon--on)").trigger("click");
    await wrapper.find("form").trigger("submit");

    expect(wrapper.emitted("confirm")).toHaveLength(1);
  });

  it("says before the click that a tab cannot go into a typed name", async () => {
    const wrapper = mountDialog({ area: null, areas: [kitchen] });

    await wrapper.find("input").setValue(`Gar${String.fromCharCode(9)}ten`);
    expect(wrapper.text()).toContain(de.common.nameCharacters);
  });

  it("leaves an old name from HA with a tab alone, so the icon can still change", async () => {
    const odd: Area = { areaId: "flur", name: `Flur${String.fromCharCode(9)}oben`, icon: null };
    const wrapper = mountDialog({ area: odd, areas: [kitchen, odd] });

    expect(wrapper.text()).not.toContain(de.common.nameCharacters);
  });
});
