// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import { useOwnStart } from "@/composables/blueprints/useOwnStart";
import de from "@/locales/de";
import { useOwnBlueprintStore, type FreshDraft } from "@/stores/ownBlueprintStore";

import OwnStartDialog from "../OwnStartDialog.vue";

/** The page "Blueprint daraus machen" for the script „Abend“; saved or not. */
function fresh(savedAs: unknown): FreshDraft {
  return {
    from: { entityId: "script.abend", name: "Abend", domain: "script" },
    savedAs,
  } as unknown as FreshDraft;
}

function setUp(draft: FreshDraft | null) {
  const own = useOwnBlueprintStore();
  own.fresh = draft;
  const startFromEntry = vi.spyOn(own, "startFromEntry").mockResolvedValue();
  const wrapper = mount(OwnStartDialog, {
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });
  return { wrapper, startFromEntry, start: useOwnStart() };
}

beforeEach(() => setActivePinia(createPinia()));

describe("„Blueprint daraus machen“ while a new one is open (review 16.12., finding 3)", () => {
  it("not saved yet: asks with the page's own question, nothing is dropped yet", async () => {
    const { wrapper, startFromEntry, start } = setUp(fresh(null));

    start.start("automation.flur");
    await wrapper.vm.$nextTick();

    expect(startFromEntry).not.toHaveBeenCalled();
    const dialog = wrapper.get("[data-own-start-dialog]");
    expect(dialog.text()).toContain("Neue Blueprint verwerfen?");
    expect(dialog.text()).toContain(
      "Die Blueprint ist noch nicht in Home Assistant. Dein Skript bleibt, wie es ist.",
    );
    expect(dialog.text()).toContain("Weiter bearbeiten");
  });

  it("„Verwerfen“ starts the next one", async () => {
    const { wrapper, startFromEntry, start } = setUp(fresh(null));
    start.start("automation.flur");
    await wrapper.vm.$nextTick();

    await wrapper.get("[data-own-start-dialog] form").trigger("submit");

    expect(startFromEntry).toHaveBeenCalledWith("automation.flur");
    expect(wrapper.find("[data-own-start-dialog]").exists()).toBe(false);
  });

  it("„Weiter bearbeiten“ keeps the page as it is", async () => {
    const { wrapper, startFromEntry, start } = setUp(fresh(null));
    start.start("automation.flur");
    await wrapper.vm.$nextTick();

    start.cancel();
    await wrapper.vm.$nextTick();

    expect(startFromEntry).not.toHaveBeenCalled();
    expect(wrapper.find("[data-own-start-dialog]").exists()).toBe(false);
  });

  it("saved already, or no page open: starts at once, like „Fertig“", () => {
    const saved = setUp(fresh({ domain: "script", path: "homeace/abend.yaml" }));
    saved.start.start("automation.flur");
    expect(saved.startFromEntry).toHaveBeenCalledWith("automation.flur");

    setActivePinia(createPinia());
    const none = setUp(null);
    none.start.start("automation.flur");
    expect(none.startFromEntry).toHaveBeenCalledWith("automation.flur");
  });
});
