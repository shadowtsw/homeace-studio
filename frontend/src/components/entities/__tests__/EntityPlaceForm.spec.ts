// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { EntityChanges, EntityProperties } from "@/types/entity";

import EntityPlaceForm from "../EntityPlaceForm.vue";

function properties(overrides: Partial<EntityProperties> = {}): EntityProperties {
  return {
    entityId: "cover.office_blind",
    domain: "cover",
    isInRegistry: true,
    name: null,
    originalName: null,
    displayName: "Office blind",
    icon: null,
    originalIcon: null,
    deviceId: "device-1",
    deviceName: "Office blind",
    deviceAreaId: "office",
    deviceEntityCount: 2,
    areaId: null,
    hasOwnName: false,
    labelIds: [],
    aliases: [],
    isHidden: false,
    hiddenBy: null,
    isDisabled: false,
    disabledBy: null,
    canEnable: true,
    display: {
      deviceClass: null,
      isDeviceClassChanged: false,
      deviceClassChoices: [],
      unit: null,
      unitChoices: [],
      precision: null,
      suggestedPrecision: null,
      canSetPrecision: false,
    },
    isFavorite: false,
    note: null,
    ...overrides,
  };
}

function show(entity: EntityProperties) {
  const saveChanges = vi.fn<(changes: EntityChanges) => Promise<EntityProperties | null>>(
    async () => entity,
  );
  const wrapper = mount(EntityPlaceForm, {
    props: {
      properties: entity,
      categoryPath: "Haus",
      allPaths: ["Haus", "Garten"],
      areas: [
        { areaId: "office", name: "Büro", icon: null },
        { areaId: "hall", name: "Flur", icon: null },
      ],
      isBusy: false,
      saveChanges,
    },
    global: {
      plugins: [createPinia(), createI18n({ legacy: false, locale: "de", messages: { de } })],
    },
  });
  return { wrapper, saveChanges };
}

describe("EntityPlaceForm: the card „Ort“ of an entity", () => {
  it("locks the area of an entity named like its device and points to „Identität“", () => {
    const { wrapper } = show(properties());

    const locked = wrapper.get(".entity-place__locked");
    expect(locked.text()).toContain("Büro (vom Gerät Office blind)");
    expect(wrapper.text()).toContain("unter „Identität“");
  });

  it("saves folder and area only with „Speichern“", async () => {
    const { wrapper, saveChanges } = show(properties({ name: "Rollo", hasOwnName: true }));
    const save = wrapper.get(".entity-place__buttons .btn--primary");
    expect(save.attributes("disabled")).toBeDefined();

    await wrapper.get("[data-place-folder] input").setValue("Garten");
    expect(wrapper.emitted("move")).toBeUndefined();

    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(wrapper.emitted("move")).toEqual([["Garten"]]);
    expect(saveChanges).not.toHaveBeenCalled();
  });

  it("„Aus dem Ordner nehmen“ empties the field; „Speichern“ takes it out", async () => {
    const { wrapper } = show(properties({ name: "Rollo", hasOwnName: true }));

    await wrapper.get(".place-folder__remove").trigger("click");
    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(wrapper.emitted("move")).toEqual([[null]]);
  });
});
