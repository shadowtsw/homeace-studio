// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { createI18n } from "vue-i18n";

import { useUnsavedForm } from "@/composables/forms/useUnsavedForm";
import de from "@/locales/de";
import { haWindow } from "@/services/iconPacksService";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useSurroundingsStore } from "@/stores/surroundingsStore";
import { useThemeEditorStore } from "@/stores/themeEditorStore";
import { PLACE } from "@/types/surroundings";
import type { EditorDraft } from "@/utils/themes/themeDraft";

import EntryHaLink from "../EntryHaLink.vue";

vi.mock("@/services/iconPacksService", () => ({ haWindow: vi.fn<() => Window | null>() }));
// The theme editor sits in that window; opening it needs the app's router
vi.mock("@/stores/settingsWindowStore", () => ({ useSettingsWindowStore: () => ({}) }));

const EDIT_PAGE = "/config/automation/edit/17";
const visited: string[] = [];

/** HA's page around HomeAce; `app` is what HA's phone app adds to it. */
function inHa(app: Record<string, unknown> = {}) {
  const page = {
    CustomEvent,
    document,
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    navigator: {},
    matchMedia: () => ({ matches: false }),
    history: { pushState: (_: unknown, __: string, path: string) => visited.push(path) },
    dispatchEvent: () => true,
    ...app,
  };
  vi.mocked(haWindow).mockReturnValue(page as unknown as ReturnType<typeof haWindow>);
}

function setup(props: { path: string | null; isViewOnly?: boolean }) {
  const wrapper = mount(EntryHaLink, {
    props: { isViewOnly: false, ...props },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });
  const link = () => wrapper.find("a");
  /** Whether the browser may follow the link itself. */
  const click = async () => {
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link().element.dispatchEvent(event);
    await wrapper.vm.$nextTick();
    return !event.defaultPrevented;
  };

  return { wrapper, link, click };
}

const keepUnsaved = () =>
  useDraftsStore().keepHelper({
    entityId: "input_number.x",
    saved: { name: "X" } as never,
    value: { name: "Y" } as never,
  });

describe("EntryHaLink", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    visited.length = 0;
    inHa();
  });
  afterEach(() => vi.mocked(haWindow).mockReset());

  it("only shows in HA, for entries HA has a page for", () => {
    expect(setup({ path: EDIT_PAGE }).link().exists()).toBe(true);
    expect(setup({ path: null }).link().exists()).toBe(false);
    expect(setup({ path: "https://evil.example/" }).link().exists()).toBe(false);

    vi.mocked(haWindow).mockReturnValue(null);
    expect(setup({ path: EDIT_PAGE }).link().exists()).toBe(false);
  });

  it.each(["http://nas:8123", "https://ha.example.org"])(
    "opens HA under its own address %s from HomeAce's own container, without a question",
    async (haUrl) => {
      vi.mocked(haWindow).mockReturnValue(null);
      useSurroundingsStore().set({
        place: PLACE.container,
        container: { haUrl, dataFolder: "/config" },
      });
      keepUnsaved();
      const { wrapper, link, click } = setup({ path: EDIT_PAGE });

      expect(link().attributes()).toMatchObject({
        href: `${haUrl}${EDIT_PAGE}`,
        target: "_blank",
        rel: "noopener",
      });
      // The browser follows the link into a new tab; HomeAce stays with the unsaved work
      expect(await click()).toBe(true);
      expect(wrapper.find("[role=dialog]").exists()).toBe(false);
      expect(visited).toEqual([]);
      expect(setup({ path: "https://evil.example/" }).link().exists()).toBe(false);
    },
  );

  it.each([PLACE.demo, PLACE.local])("has no link outside HA in the place %s", (place) => {
    vi.mocked(haWindow).mockReturnValue(null);
    useSurroundingsStore().set({ place, container: null });

    expect(setup({ path: EDIT_PAGE }).link().exists()).toBe(false);
  });

  it("is left out in the demo app, whose entries are invented", () => {
    useSurroundingsStore().place = PLACE.demoApp;

    expect(setup({ path: EDIT_PAGE }).link().exists()).toBe(false);
  });

  it("opens a new tab in a browser, so unsaved edits stay here", async () => {
    keepUnsaved();
    const { wrapper, link, click } = setup({ path: EDIT_PAGE });

    expect(link().attributes()).toMatchObject({
      href: EDIT_PAGE,
      target: "_blank",
      rel: "noopener",
      title: "In Home Assistant bearbeiten",
    });
    expect(await click()).toBe(true);
    expect(visited).toEqual([]);
    expect(wrapper.find("[role=dialog]").exists()).toBe(false);
  });

  it("stays in the same window in HA's app", async () => {
    inHa({ externalApp: {} });
    const { wrapper, click } = setup({ path: EDIT_PAGE });

    expect(await click()).toBe(false);
    expect(visited).toEqual([EDIT_PAGE]);
    expect(wrapper.find("[role=dialog]").exists()).toBe(false);
  });

  it("asks in HA's app before unsaved edits get lost", async () => {
    inHa({ externalApp: {} });
    keepUnsaved();
    const { wrapper, click } = setup({ path: EDIT_PAGE });

    expect(await click()).toBe(false);
    expect(wrapper.find("[role=dialog]").exists()).toBe(true);
    expect(visited).toEqual([]);

    await wrapper.get("[role=dialog] button[type=button]").trigger("click");
    expect(wrapper.find("[role=dialog]").exists()).toBe(false);
    expect(visited).toEqual([]);

    await click();
    await wrapper.get("[role=dialog]").trigger("submit");
    expect(visited).toEqual([EDIT_PAGE]);
    expect(wrapper.find("[role=dialog]").exists()).toBe(false);
  });

  it.each<{ work: string; keep: () => void }>([
    {
      work: "a changed theme",
      keep: () => {
        useThemeEditorStore().draft = { name: "Mein Theme" } as EditorDraft;
      },
    },
    { work: 'a card under "Eigenschaften"', keep: () => useUnsavedForm(ref(true)) },
    {
      work: "a group",
      keep: () =>
        useGroupDraftsStore().keepEdit({
          entityId: "light.ground",
          saved: { members: ["light.a", "light.b"], hideMembers: true },
          value: { members: ["light.a"], hideMembers: true },
          showAgain: [],
        }),
    },
    {
      work: "a blueprint being filled in",
      keep: () => {
        useBlueprintFillStore().fill = {
          name: "Flur",
          values: {},
          recipe: { ingredients: [] },
        } as unknown as BlueprintFill;
      },
    },
  ])("asks in HA's app about $work too, as closing the page does", async ({ keep }) => {
    inHa({ externalApp: {} });
    const { wrapper, click } = setup({ path: EDIT_PAGE });
    const page = effectScope();
    page.run(keep);

    await click();
    page.stop();

    expect(wrapper.find("[role=dialog]").text()).toContain(de.detail.ha.leaveText);
    expect(visited).toEqual([]);
  });

  it("does not promise editing where HA can only show it", () => {
    const shown = setup({ path: "/config/automation/show/automation.x" });
    expect(shown.link().text()).toBe("In HA ansehen");

    const elsewhere = setup({ path: EDIT_PAGE, isViewOnly: true });
    expect(elsewhere.link().text()).toBe("In HA ansehen");
    expect(setup({ path: EDIT_PAGE }).link().text()).toBe("In HA bearbeiten");
  });
});
