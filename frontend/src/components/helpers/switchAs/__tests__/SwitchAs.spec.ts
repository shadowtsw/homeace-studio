// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { computed } from "vue";
import { createI18n } from "vue-i18n";

import type { AskedUsers } from "@/composables/dependencies/useAskedUsers";
import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";

import SwitchAsDialog from "../SwitchAsDialog.vue";
import SwitchAsSection from "../SwitchAsSection.vue";

const i18n = () => createI18n({ legacy: false, locale: "de", messages: { de } });

const user = (entityId: string, name: string) => ({ entityId, name }) as never;

/** Who uses the switch: the answer, or that there is none (yet). */
function mountDialog(users: never[] = [], state: "known" | "searching" | "failed" = "known") {
  const asked: AskedUsers = {
    users: computed(() => users),
    unread: computed(() => []),
    isSearching: computed(() => state === "searching"),
    isSlow: computed(() => state === "searching"),
    hasFailed: computed(() => state === "failed"),
  };

  return mount(SwitchAsDialog, {
    props: {
      target: { entityId: "switch.steckdose", name: "Steckdose Stehlampe", categoryPath: null },
      asked,
      isBusy: false,
    },
    global: { plugins: [i18n()], stubs: { DependencyUserRow: true } },
  });
}

const helper = (overrides: Partial<Entry> = {}): Entry =>
  ({
    entityId: "light.steckdose_stehlampe",
    kind: "helper",
    domain: "light",
    name: "Steckdose Stehlampe",
    switchAs: { switchId: "switch.steckdose", invert: false },
    ...overrides,
  }) as Entry;

beforeEach(() => {
  setActivePinia(createPinia());
});

describe("SwitchAsDialog", () => {
  it("offers the six kinds in HA's words, light chosen", () => {
    const wrapper = mountDialog();
    const tiles = wrapper.findAll("[data-switch-as-kind]");

    expect(tiles.map((tile) => tile.text())).toEqual([
      "Leuchte",
      "Abdeckung",
      "Ventilator",
      "Schloss",
      "Sirene",
      "Ventil",
    ]);
    expect(tiles[0]?.attributes("aria-checked")).toBe("true");
    expect(wrapper.text()).toContain("Home Assistant legt eine neue Leuchte „Steckdose Stehlampe“");
  });

  it("shows 'Zustand umkehren' only where HA uses it and sends it only there", async () => {
    const wrapper = mountDialog();
    expect(wrapper.find('[role="switch"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("nur bei Abdeckung, Schloss und Ventil");

    await wrapper.find('[data-switch-as-kind="cover"]').trigger("click");
    await wrapper.find('[role="switch"]').trigger("click");
    expect(wrapper.text()).toContain("„An“ am Schalter heißt dann „Geschlossen“");
    await wrapper.find("form").trigger("submit");
    expect(wrapper.emitted("confirm")?.[0]).toEqual([{ kind: "cover", invert: true }]);

    // Back to a light: the toggle is gone and "invert" with it
    await wrapper.find('[data-switch-as-kind="light"]').trigger("click");
    await wrapper.find("form").trigger("submit");
    expect(wrapper.emitted("confirm")?.[1]).toEqual([{ kind: "light", invert: false }]);
  });

  it("names how many entries use the switch, or that none does", () => {
    expect(mountDialog().find("[data-switch-as-users]").text()).toBe(
      "Kein Eintrag nutzt den Schalter.",
    );
    const used = mountDialog([user("automation.a", "A"), user("scene.b", "B")]);
    expect(used.find("[data-switch-as-users]").text()).toMatch(/^2 Einträge nutzen den Schalter/);
  });

  it("does not say that none does before it knows (0.18)", () => {
    const line = (state: "searching" | "failed") =>
      mountDialog([], state).find("[data-switch-as-users]").text();
    expect(line("searching")).toBe(de.deps.askedSearching);
    expect(line("failed")).toBe(de.deps.askedFailed);
  });
});

describe("SwitchAsSection", () => {
  const mountSection = (isDisabled = false) =>
    mount(SwitchAsSection, {
      props: { entityId: "switch.steckdose", isDisabled, isHidden: true, isBusy: false },
      global: { plugins: [i18n()] },
    });

  it("offers 'Als Leuchte, Abdeckung … anzeigen …', off while the switch is disabled", async () => {
    const wrapper = mountSection();
    await wrapper.find("[data-switch-as-start]").trigger("click");
    expect(wrapper.emitted("start")).toHaveLength(1);

    // Disabled switch: dimmed, a click says why and starts nothing (Fund 19)
    const locked = mountSection(true);
    const button = locked.find("[data-switch-as-start]");
    expect(button.attributes("aria-disabled")).toBe("true");
    expect(button.classes()).toContain("btn--dimmed");
    await button.trigger("click");
    expect(locked.emitted("start")).toBeUndefined();
    expect(locked.find("[data-blocked-reason]").text()).toBe(
      "Geht erst, wenn der Schalter aktiviert ist",
    );
  });

  it("names the helper that shows the switch, with the way to it and back", async () => {
    useEntriesStore().entries = [helper()];
    const wrapper = mountSection();

    expect(wrapper.find("[data-switch-as-start]").exists()).toBe(false);
    expect(wrapper.text()).toContain(
      "Erscheint in Home Assistant als Leuchte „Steckdose Stehlampe“ (Helfer). Der Schalter ist ausgeblendet",
    );
    await wrapper.find("[data-switch-as-open]").trigger("click");
    await wrapper.find("[data-switch-as-undo]").trigger("click");
    expect(wrapper.emitted("open")?.[0]).toEqual(["light.steckdose_stehlampe"]);
    expect(wrapper.emitted("undo")?.[0]?.[0]).toMatchObject({
      entityId: "light.steckdose_stehlampe",
    });
  });
});
