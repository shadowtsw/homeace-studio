// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed } from "vue";
import { createI18n } from "vue-i18n";

import { FLOW_EVENT_LINES } from "@/composables/flow/flowEditing";
import de from "@/locales/de";
import { fetchEventValues } from "@/services/editorService";
import { useEditorStore } from "@/stores/editorStore";
import { useEventValuesStore } from "@/stores/eventValuesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { ChipEdit, EntityOption, ValueEditor } from "@/types/editor";
import type { LiveState } from "@/utils/live/liveStates";

import ChipEditorPopover from "../ChipEditorPopover.vue";

vi.mock("@/services/editorService", async (importOriginal) => {
  const actual = await importOriginal<object>();

  return {
    ...actual,
    fetchEventValues: vi.fn<() => Promise<unknown>>(),
  };
});

// jsdom lays nothing out, so it watches neither sizes nor media
window.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
window.matchMedia = (query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaQueryList;

const DIMMER = "event.dimmer_action";
const dimmer = {
  entityId: DIMMER,
  name: "Dimmer Action",
  shortName: "Action",
  domain: "event",
  state: "t",
  eventType: "press",
  eventValues: { button: "on" },
  options: null,
} as unknown as EntityOption;
const light = {
  entityId: "light.flur",
  domain: "light",
  state: "on",
  options: null,
} as EntityOption;

/** What HA's history saw: press with up, on, off; hold with down. */
const HISTORY = {
  entityId: DIMMER,
  days: 10,
  isTrimmed: false,
  types: [
    {
      eventType: "press",
      keys: ["button"],
      values: [{ button: "up" }, { button: "on" }, { button: "off" }],
      count: 3,
    },
    { eventType: "hold", keys: ["button"], values: [{ button: "down" }], count: 1 },
  ],
};

const buttonOf = (entityId: string): ValueEditor => ({
  type: "values",
  stateOf: { entityIds: [entityId], attribute: "button" },
});

function setup({
  editor = buttonOf(DIMMER),
  value = "on",
  types = null,
}: { editor?: ValueEditor; value?: unknown; types?: string[] | null } = {}) {
  const pinia = createPinia();
  setActivePinia(pinia);
  useSettingsStore().locale = "de";
  // HA's words are there (none for a button's values), as in the app
  const words = { light: { on: "An", off: "Aus" }, "event:event_type": { press: "Einfachdruck" } };
  const catalog = { triggers: {}, conditions: {}, actions: {}, states: words, attributes: {} };
  useEditorStore().catalogs = { de: catalog };
  const lookups = useLookupsStore();
  lookups.entities = [dimmer, light];
  lookups.loadEntities = vi.fn<() => Promise<void>>();
  const typesAt = vi.fn<() => string[] | null>(() => types);

  const edit: ChipEdit = {
    path: ["actions", 1, "if", 1, "state"],
    title: "Ist",
    editor,
    value,
    isRemovable: false,
  };
  const wrapper = mount(ChipEditorPopover, {
    props: {
      edit,
      anchor: document.body,
      isTechnicalDetailsVisible: false,
      usedIds: [],
      areaId: null,
    },
    global: {
      plugins: [pinia, createI18n({ legacy: false, locale: "de", messages: { de } })],
      provide: { [FLOW_EVENT_LINES as symbol]: { lines: computed(() => new Map()), typesAt } },
      stubs: { teleport: true },
    },
  });

  return {
    wrapper,
    typesAt,
    suggestions: () =>
      wrapper.findAll(".chip-editor__suggestion").map((item) => item.text().replace(/\s+/g, " ")),
    suggest: (text: string) =>
      wrapper
        .findAll(".chip-editor__suggestion")
        .find((item) => item.text().startsWith(text))
        ?.trigger("click"),
    chosen: () => wrapper.findAll(".values-editor__item").map((item) => item.text()),
    notes: () => wrapper.findAll(".chip-editor-suggestions__note").map((item) => item.text()),
    apply: async () => {
      await wrapper.get(".btn--primary").trigger("click");
      return wrapper.emitted("apply")?.map(([sent]) => sent) ?? [];
    },
  };
}

describe("the value window of an event's value (0.17.0, Fund 29)", () => {
  beforeEach(() => {
    vi.mocked(fetchEventValues).mockReset();
    vi.mocked(fetchEventValues).mockResolvedValue(HISTORY);
  });

  it("offers the values the history saw for the kind its Wenn / Dann checks", async () => {
    const { suggestions, typesAt } = setup({ types: ["press"] });
    await flushPromises();

    expect(fetchEventValues).toHaveBeenCalledWith(DIMMER);
    expect(typesAt).toHaveBeenCalledWith({
      path: ["actions", 1, "if", 1, "state"],
      entityId: DIMMER,
    });
    expect(suggestions()).toEqual(["up", "on", "off"]);
  });

  it("offers the values of every kind when its branch does not tell", async () => {
    const { suggestions } = setup();
    await flushPromises();

    expect(suggestions()).toEqual(["up", "on", "off", "down"]);
  });

  it("says first that a press shows up here, and last where the values come from", async () => {
    const { notes } = setup();
    await flushPromises();

    expect(notes()).toEqual([
      expect.stringMatching(/^Fehlt eine Taste\? Drück sie jetzt, sie erscheint hier\./),
      "Home Assistant kennt nur Werte, die schon einmal kamen (Verlauf der letzten 10 Tage).",
    ]);
  });

  it("names the kind it filters by in HA's word, under the values (owner 15.12.)", async () => {
    const { notes } = setup({ types: ["press", "hold"] });
    await flushPromises();

    expect(notes().at(-1)).toBe(
      "Home Assistant kennt nur Werte, die schon einmal kamen (Verlauf der letzten 10 Tage, für „Einfachdruck, hold“).",
    );
  });

  it("shows a value that comes live, marked „Gerade gekommen“", async () => {
    const { suggestions, wrapper } = setup({ types: ["press"] });
    await flushPromises();
    useEventValuesStore().learn([
      {
        entityId: DIMMER,
        events: [{ eventType: "press", values: { button: "left" } }],
      } as unknown as LiveState,
    ]);
    await wrapper.vm.$nextTick();

    expect(suggestions()).toEqual(["up", "on", "off", "left Gerade gekommen"]);
  });

  it("keeps several, a typed one, and a chosen one the list does not know", async () => {
    const { suggest, chosen, wrapper, apply } = setup({ value: ["on", "mystery"] });
    await flushPromises();

    expect(chosen()).toEqual(["on", "mystery"]);
    await suggest("up");
    await wrapper.get(".values-editor__new input").setValue("typed");

    expect(await apply()).toEqual([["on", "mystery", "up", "typed"]]);
  });

  it("says when the history could not be read, and still learns live", async () => {
    vi.mocked(fetchEventValues).mockRejectedValue(new Error("down"));
    const { notes, suggestions } = setup();
    await flushPromises();

    expect(notes().at(-1)).toBe(
      "Den Verlauf konnte HomeAce nicht lesen; es zeigt nur, was jetzt kommt.",
    );
    // What the last event brought is known anyway
    expect(suggestions()).toEqual(["on"]);
  });

  it("leaves every other value alone", async () => {
    const { suggestions, notes } = setup({ editor: buttonOf("light.flur") });
    await flushPromises();

    expect(fetchEventValues).not.toHaveBeenCalled();
    expect(suggestions()).toEqual([]);
    expect(notes()).toEqual([]);
  });
});
