// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";

import FillListRow from "../FillListRow.vue";

const option = (entityId: string, state: string): EntityOption =>
  ({
    entityId,
    name: entityId,
    shortName: entityId,
    domain: "light",
    state,
    unit: null,
  }) as EntityOption;

function setup(entityId: string, state: string) {
  useLookupsStore().entities = [option(entityId, state)];

  return mount(FillListRow, {
    props: {
      row: { id: entityId, name: entityId, areaId: null, folder: null, isDevice: false },
      isChosen: false,
      areaName: null,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("FillListRow: the state (0.17.1, Code-Prüfung)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('shows "nicht verfügbar" in the warning color', () => {
    const wrapper = setup("light.lamp", "unavailable");

    expect(wrapper.get(".thing-face__state").classes()).toContain("thing-face__state--off");
  });

  it("leaves a state that is there in the normal color", () => {
    const wrapper = setup("light.lamp", "on");

    expect(wrapper.get(".thing-face__state").classes()).not.toContain("thing-face__state--off");
  });
});
