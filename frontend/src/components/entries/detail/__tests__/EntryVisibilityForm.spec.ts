// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { Entry, EntryDetails } from "@/types/entry";

import EntryVisibilityForm from "../EntryVisibilityForm.vue";

const ask = vi.hoisted(() => vi.fn<(entityId: string) => Promise<EntryDetails>>());
vi.mock("@/services/entriesService", () => ({ fetchEntryDetails: ask }));

const entryOf = (entityId: string): Entry =>
  ({ entityId, kind: "script", isDisabled: false, isHidden: false }) as Entry;

async function show() {
  const wrapper = mount(EntryVisibilityForm, {
    props: { entry: entryOf("script.hall"), isBusy: false },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  await flushPromises();
  return wrapper;
}

/** The aliases go to HA as a whole list: an empty one after a failed read would replace all. */
describe("EntryVisibilityForm: aliases that could not be read", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    ask.mockReset();
  });
  afterEach(() => vi.restoreAllMocks());

  it("keeps the known ones when reading them again fails, so a new alias replaces none", async () => {
    ask.mockResolvedValueOnce({ aliases: ["Flurlicht", "Dielenlicht"] });
    const wrapper = await show();

    // Any change in HA brings a new list of entries, and the aliases are read again
    ask.mockRejectedValueOnce(new Error("timeout"));
    await wrapper.setProps({ entry: entryOf("script.hall") });
    await flushPromises();
    await wrapper.get("input[maxlength='100']").setValue("Neu");
    await wrapper.get("form").trigger("submit");

    expect(wrapper.emitted("save")).toEqual([[{ aliases: ["Flurlicht", "Dielenlicht", "Neu"] }]]);
  });

  it("offers nothing to add while none are known", async () => {
    ask.mockRejectedValue(new Error("timeout"));
    const wrapper = await show();

    expect(wrapper.text()).toContain(de.visibility.loading);
    expect(wrapper.find("form").exists()).toBe(false);
  });

  it("does not show the aliases of the entry before", async () => {
    ask.mockResolvedValueOnce({ aliases: ["Flurlicht"] });
    const wrapper = await show();
    ask.mockRejectedValueOnce(new Error("timeout"));
    await wrapper.setProps({ entry: entryOf("script.bath") });
    await flushPromises();

    expect(wrapper.text()).not.toContain("Flurlicht");
    expect(wrapper.find("form").exists()).toBe(false);
  });
});
