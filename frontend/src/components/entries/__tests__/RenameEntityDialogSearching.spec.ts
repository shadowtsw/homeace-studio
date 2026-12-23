// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { fetchReferences, type EntityReference } from "@/services/renameService";
import type { RenameTarget } from "@/types/entry";

import RenameEntityDialog from "../RenameEntityDialog.vue";

vi.mock("@/services/renameService", () => ({
  fetchReferences: vi.fn<() => Promise<EntityReference[]>>(),
}));

const SEARCHING = "Die Verweise werden noch gesucht.";

/** The dialog with the new ID typed, while the search for the references has no answer yet. */
async function openSearching() {
  let found!: (references: EntityReference[]) => void;
  vi.mocked(fetchReferences).mockReturnValue(new Promise((resolve) => (found = resolve)));
  const wrapper = mount(RenameEntityDialog, {
    props: {
      entry: { entityId: "light.flur", name: "Flur" } as RenameTarget,
      preset: null,
      takenIds: new Set<string>(),
      isBusy: false,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await wrapper.find("input.field-input").setValue("diele");
  const button = () => wrapper.get('button[type="submit"]');
  return { wrapper, button, found };
}

beforeEach(() => {
  setActivePinia(createPinia());
});

// Owner 23.12.: "ID ändern" is dimmed while "Wird gesucht …" stands there and did not say why
describe("RenameEntityDialog: „ID ändern“ while the references are searched", () => {
  it("is dimmed and carries the reason as its tooltip", async () => {
    const { wrapper, button } = await openSearching();

    expect(wrapper.text()).toContain(de.renameId.loading);
    expect(button().classes()).toContain("btn--dimmed");
    expect(button().attributes("aria-disabled")).toBe("true");
    expect(button().attributes("title")).toBe(SEARCHING);
    // Nothing next to it before a click
    expect(wrapper.find(".missing-note").exists()).toBe(false);
  });

  it("a click renames nothing and says the reason next to the button", async () => {
    const { wrapper } = await openSearching();

    await wrapper.find("form").trigger("submit");

    expect(wrapper.emitted("confirm")).toBeUndefined();
    expect(wrapper.get(".missing-note").text()).toBe(SEARCHING);
  });

  it("the reason goes when the references are there, and the click renames", async () => {
    const { wrapper, button, found } = await openSearching();
    await wrapper.find("form").trigger("submit");

    found([]);
    await flushPromises();

    expect(wrapper.find(".missing-note").exists()).toBe(false);
    expect(button().attributes("title")).toBeUndefined();
    expect(button().classes()).not.toContain("btn--dimmed");

    await wrapper.find("form").trigger("submit");

    expect(wrapper.emitted("confirm")).toEqual([["light.diele", true]]);
  });

  it("an empty field is still said first, as „Noch offen“", async () => {
    const { wrapper } = await openSearching();
    await wrapper.find("input.field-input").setValue("");

    await wrapper.find("form").trigger("submit");

    expect(wrapper.find(".missing-note").text()).toContain(de.renameId.label);
    expect(wrapper.find(".missing-note").text()).not.toContain(SEARCHING);
  });
});
