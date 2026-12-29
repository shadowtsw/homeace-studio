// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import AppIcon from "@/components/common/AppIcon.vue";
import de from "@/locales/de";
import { fetchIconPackResources, haWindow, loadIconScripts } from "@/services/iconPacksService";
import { useSurroundingsStore } from "@/stores/surroundingsStore";
import { PLACE, type Place } from "@/types/surroundings";

import IconField from "../IconField.vue";
import IconPicker from "../IconPicker.vue";

vi.mock("@/services/iconPacksService", () => ({
  fetchIconPackResources: vi.fn<() => Promise<string[]>>(),
  loadIconScripts: vi.fn<() => Promise<void>>(),
  haWindow: vi.fn<() => Window | null>(),
  iconSets: () => ({}),
}));

const ICON = "phu:wallbox";
const LEFT_OUT =
  "„phu:wallbox“ kommt aus dem Icon-Paket „phu“. Im eigenen Container zeigt HomeAce keine Icons aus Paketen, Home Assistant schon.";
const NOT_LOADED =
  "„phu:wallbox“ kommt aus dem Icon-Paket „phu“, das gerade nicht geladen ist. Gespeichert bleibt es trotzdem.";

const plugins = () => [createI18n({ legacy: false, locale: "de", messages: { de } })];

/** The icon field, the open search and the icon itself, all with an icon from a pack. */
async function showAt(place: Place) {
  const isInHa = place === PLACE.app || place === PLACE.demoApp;
  vi.mocked(haWindow).mockReturnValue(isInHa ? window : null);
  const facts = { haUrl: "http://nas:8123", dataFolder: "/config" };
  const container = place === PLACE.container ? facts : null;
  useSurroundingsStore().set({ place, container });

  const field = mount(IconField, {
    props: { modelValue: ICON, fallback: "mdi-robot", label: "Icon" },
    global: { plugins: plugins() },
  });
  const search = mount(IconPicker, {
    props: { field: field.element.parentElement as HTMLElement, value: ICON },
    global: { plugins: plugins() },
  });
  const icon = mount(AppIcon, { props: { icon: ICON, fallback: "mdi-robot" } });
  await flushPromises();

  return {
    note: field.find(".icon-field__note").text(),
    hint: search.find(".icon-picker__hint").text(),
    icon: icon.get(".mdi"),
  };
}

describe("icons from icon packs, by place", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchIconPackResources).mockResolvedValue(["/hacsfiles/icons.js"]);
    setActivePinia(createPinia());
  });

  it("loads no script in HomeAce's own container and says why the icon is missing", async () => {
    const { note, hint, icon } = await showAt(PLACE.container);

    expect(fetchIconPackResources).not.toHaveBeenCalled();
    expect(loadIconScripts).not.toHaveBeenCalled();
    expect(note).toBe(LEFT_OUT);
    expect(hint).toBe(
      "Im eigenen Container zeigt HomeAce keine Icons aus Paketen. Du kannst den Namen ins Feld tippen, Home Assistant zeigt das Icon dann.",
    );
    expect(icon.classes()).toContain("mdi-robot");
    expect(icon.attributes("title")).toBe(LEFT_OUT);
  });

  it.each([PLACE.app, PLACE.demoApp])("stays as it was in the place %s", async (place) => {
    const { note, hint, icon } = await showAt(place);

    expect(loadIconScripts).toHaveBeenCalledWith(["/hacsfiles/icons.js"]);
    expect(note).toBe(NOT_LOADED);
    expect(hint).toBe(de.icons.hintOpenDashboard);
    expect(icon.attributes("title")).toBeUndefined();
  });

  it("stays as it was in the local demo", async () => {
    const { note, hint, icon } = await showAt(PLACE.demo);

    expect(loadIconScripts).not.toHaveBeenCalled();
    expect(note).toBe(NOT_LOADED);
    expect(hint).toBe(de.icons.hintOutsideHa);
    expect(icon.attributes("title")).toBeUndefined();
  });

  it("says nothing about standard icons in the container", async () => {
    await showAt(PLACE.container);
    const icon = mount(AppIcon, { props: { icon: "mdi:lamp", fallback: "x" } }).get(".mdi");

    expect(icon.attributes("title")).toBeUndefined();
  });
});
