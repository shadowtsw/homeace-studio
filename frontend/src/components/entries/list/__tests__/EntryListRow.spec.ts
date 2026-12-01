// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { Entry } from "@/types/entry";

import EntryListRow from "../EntryListRow.vue";

function entry(entityId: string): Entry {
  return {
    entityId,
    kind: "automation",
    domain: "automation",
    name: "Licht",
    icon: null,
    categoryId: null,
    categoryPath: null,
    labels: [],
    area: null,
    state: "on",
    isDisabled: false,
    isHidden: false,
    isInRegistry: true,
    haPage: null,
    isFavorite: false,
    note: null,
  };
}

function setup(entityId: string, overrides: Partial<Entry> = {}) {
  const wrapper = mount(EntryListRow, {
    props: {
      entry: { ...entry(entityId), ...overrides },
      isSelected: false,
      isTechnicalDetailsVisible: false,
      hasUnsavedChanges: false,
      isChecked: false,
      isCheckActive: false,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });

  return { wrapper, copy: () => wrapper.get(`button[title="${de.detail.duplicate}"]`) };
}

describe("EntryListRow: the state", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("reads in HA's words, those of the device class included", () => {
    const helper = { kind: "helper", state: "on" } as const;
    const people = { ...helper, statePlaces: ["binary_sensor.occupancy"] };
    const states = {
      timer: { idle: "Leerlauf" },
      "binary_sensor.occupancy": { on: "Erkannt" },
    };
    useSettingsStore().locale = "de";
    useEditorStore().catalogs = { de: { triggers: {}, conditions: {}, actions: {}, states } };
    useEntriesStore().entries = [{ ...entry("binary_sensor.jemand_da"), ...people }];

    const timer = setup("timer.licht", { ...helper, domain: "timer", state: "idle" });
    const person = setup("binary_sensor.jemand_da", { ...people, domain: "binary_sensor" });
    const gone = setup("timer.alt", { ...helper, domain: "timer", state: "unavailable" });
    const state = ({ wrapper }: typeof timer) => wrapper.get(".entry-list-row__state").text();

    expect([state(timer), state(person), state(gone)]).toEqual([
      "Leerlauf",
      "Erkannt",
      "nicht erreichbar",
    ]);
  });
});

describe("EntryListRow: duplicating", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("shows that the copy is on its way, and takes no second click meanwhile", async () => {
    const { wrapper, copy } = setup("automation.a");
    const other = setup("automation.b");
    let finish: () => void = () => undefined;
    const answer = new Promise<void>((done) => (finish = done));

    expect(copy().attributes("aria-busy")).toBe("false");
    await copy().trigger("click");
    expect(wrapper.emitted("duplicate")).toHaveLength(1);

    const running = useBusyStore().track(BUSY_KEY.duplicate("automation.a"), () => answer);
    await wrapper.vm.$nextTick();
    expect(copy().attributes("aria-busy")).toBe("true");
    expect(copy().attributes("disabled")).toBeDefined();
    expect(other.copy().attributes("aria-busy")).toBe("false");

    await copy().trigger("click");
    expect(wrapper.emitted("duplicate")).toHaveLength(1);

    finish();
    await running;
    await wrapper.vm.$nextTick();
    expect(copy().attributes("aria-busy")).toBe("false");
    expect(copy().attributes("disabled")).toBeUndefined();
  });
});
