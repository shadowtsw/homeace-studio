// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import EntityPickerRow from "../EntityPickerRow.vue";

const option = (entityId: string, state = "on"): EntityOption =>
  ({ entityId, name: entityId, domain: entityId.split(".")[0], state, unit: null }) as EntityOption;

function setup(entity: EntityOption) {
  return mount(EntityPickerRow, {
    props: {
      entity,
      label: "Name",
      place: "Terrasse",
      isSelected: false,
      isTechnicalDetailsVisible: false,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("EntityPickerRow (0.17.1, Code-Prüfung)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('shows a script like the normal list: colored by kind, "Skript · Bereich"', () => {
    useEntriesStore().entries = [
      { entityId: "script.evening", kind: "script", domain: "script", icon: null } as Entry,
    ];
    const wrapper = setup(option("script.evening"));

    expect(wrapper.find(".thing-face--entry").exists()).toBe(true);
    expect(wrapper.get(".thing-face__icon").classes()).toContain("kind-script");
    expect(wrapper.get(".thing-face__sub").text()).toBe("Skript · Terrasse");
  });

  it("leaves an entity as it is: grey symbol, the area below", () => {
    const wrapper = setup(option("light.lamp"));

    expect(wrapper.find(".thing-face--entity").exists()).toBe(true);
    expect(wrapper.get(".thing-face__sub").text()).toBe("Terrasse");
  });

  it('shows "nicht verfügbar" in the warning color', () => {
    const wrapper = setup(option("light.lamp", "unavailable"));

    expect(wrapper.get(".thing-face__state").classes()).toContain("thing-face__state--off");
  });
});
