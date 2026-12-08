// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { haWindow } from "@/services/iconPacksService";
import { useDraftsStore } from "@/stores/draftsStore";
import { usePreferencesStore } from "@/stores/preferencesStore";

import EntryHaLink from "../EntryHaLink.vue";

vi.mock("@/services/iconPacksService", () => ({ haWindow: vi.fn<() => Window | null>() }));

const EDIT_PAGE = "/config/automation/edit/17";
const visited: string[] = [];

/** HA's page around HomeAce; `app` is what HA's phone app adds to it. */
function inHa(app: Record<string, unknown> = {}) {
  const page = {
    CustomEvent,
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

  it("is left out in the demo app, whose entries are invented", () => {
    usePreferencesStore().isDemoAddon = true;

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

  it("does not promise editing where HA can only show it", () => {
    const shown = setup({ path: "/config/automation/show/automation.x" });
    expect(shown.link().text()).toBe("In HA ansehen");

    const elsewhere = setup({ path: EDIT_PAGE, isViewOnly: true });
    expect(elsewhere.link().text()).toBe("In HA ansehen");
    expect(setup({ path: EDIT_PAGE }).link().text()).toBe("In HA bearbeiten");
  });
});
