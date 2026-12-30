// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useDragSession } from "@/composables/dragDrop/useDragSession";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { EntityOption } from "@/types/editor";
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

describe("EntryListRow: a password helper", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("says that its value is hidden; a helper without any state says nothing", () => {
    const helper = { kind: "helper", domain: "input_text" } as const;
    const pin = setup("input_text.pin", { ...helper, state: "", isStateHidden: true });
    const loading = setup("input_text.neu", { ...helper, state: null });

    expect(pin.wrapper.get(".entry-list-row__state").text()).toBe("verdeckt");
    expect(loading.wrapper.find(".entry-list-row__state").exists()).toBe(false);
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

describe("EntryListRow: ticking by clicking the row", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const open = ".entry-list-row__open";

  // Fund 155: a held Enter would click the button again and again (jsdom makes no click of a key,
  // so the test reads whether the browser is told not to)
  it("takes a held Strg+Enter as one click", () => {
    const { wrapper } = setup("automation.a");
    const press = (init: KeyboardEventInit): boolean =>
      wrapper
        .get(open)
        .element.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", cancelable: true, ...init }),
        );

    expect(press({ ctrlKey: true })).toBe(true);
    expect(press({ ctrlKey: true, repeat: true })).toBe(false);
    expect(press({ repeat: true })).toBe(true);
  });

  it("opens without a key; Strg and ⌘ tick, Shift ticks a range, neither opens", async () => {
    const { wrapper } = setup("automation.a");

    for (const keys of [{}, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) {
      await wrapper.get(open).trigger("click", keys);
    }

    expect(wrapper.emitted("select")).toEqual([["automation.a"]]);
    expect(wrapper.emitted("check")).toEqual([
      ["automation.a", false],
      ["automation.a", false],
      ["automation.a", true],
    ]);
  });

  it("a row that cannot be ticked says why and does not open", async () => {
    const { wrapper } = setup("automation.a", { isInRegistry: false });

    await wrapper.get(open).trigger("click", { ctrlKey: true });

    expect(wrapper.get("[data-blocked-reason]").text()).toBe(de.detail.notInRegistry);
    expect(wrapper.emitted("check")).toBeUndefined();
    expect(wrapper.emitted("select")).toBeUndefined();
  });

  it("the row's buttons do their own job with a key held; a double click does not rename", async () => {
    const { wrapper, copy } = setup("automation.a");

    await copy().trigger("click", { ctrlKey: true });
    await wrapper.get(".entry-list-row__name-text").trigger("dblclick", { ctrlKey: true });

    expect(wrapper.emitted("duplicate")).toHaveLength(1);
    expect(wrapper.emitted("startRename")).toBeUndefined();
    expect(wrapper.emitted("check")).toBeUndefined();
  });

  it("Shift+press marks no text; a plain or Strg press is left to the browser", () => {
    const { wrapper } = setup("automation.a");
    const press = (keys: MouseEventInit): boolean => {
      const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true, ...keys });
      wrapper.get(open).element.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect([press({ shiftKey: true }), press({ ctrlKey: true }), press({})]).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe("EntryListRow: dragging", () => {
  beforeEach(() => setActivePinia(createPinia()));

  /** Pressed and moved far enough; the drag that runs then, ended again. */
  async function draggedFrom({ wrapper }: ReturnType<typeof setup>) {
    const move = (type: string, clientX: number) =>
      new MouseEvent(type, { clientX, clientY: 0, button: 0, buttons: 1, bubbles: true });
    const session = useDragSession();
    const row = wrapper.get(".entry-list-row").element;
    row.dispatchEvent(Object.assign(move("pointerdown", 0), { pointerType: "mouse" }));
    document.dispatchEvent(Object.assign(move("pointermove", 40), { pointerType: "mouse" }));
    const id = session.active.value?.id ?? null;
    session.cancel();
    return id;
  }

  it("a row from YAML without an `id` can be dragged as well: tabs and flows take it (0.18)", async () => {
    expect(await draggedFrom(setup("automation.a"))).toBe("automation.a");
    expect(await draggedFrom(setup("automation.yaml", { isInRegistry: false }))).toBe(
      "automation.yaml",
    );
  });
});

describe("EntryListRow: same name twice (0.17.3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const active = (entityId: string, name: string): EntityOption =>
    ({ entityId, name, shortName: name, domain: "automation", state: "on" }) as EntityOption;
  const secondLine = (entityId: string) =>
    setup(entityId).wrapper.get(".entry-list-row__sub").text();

  it("shows the ID of two entries with one name, and the kind for a name of its own", () => {
    useLookupsStore().entities = [
      active("automation.licht", "Licht"),
      active("automation.licht_2", "Licht"),
      active("automation.rollo", "Rollo"),
    ];

    expect(secondLine("automation.licht")).toBe("automation.licht");
    expect(secondLine("automation.licht_2")).toBe("automation.licht_2");
    expect(secondLine("automation.rollo")).toBe("Automation");
  });

  it("stays quiet while the other one is not an active entity (disabled in HA)", () => {
    useLookupsStore().entities = [active("automation.licht", "Licht")];
    useLookupsStore().disabledEntities = [active("automation.licht_2", "Licht")];

    expect(secondLine("automation.licht")).toBe("Automation");
  });
});
