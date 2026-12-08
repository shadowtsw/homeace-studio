// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { haWindow } from "@/services/iconPacksService";

import DemoNote from "../DemoNote.vue";

vi.mock("@/services/iconPacksService", () => ({ haWindow: vi.fn<() => Window | null>() }));

const REAL_PAGE = "/hassio/addon/d47481fc_homeace_studio/info";
const visited: string[] = [];

/** HA's page around HomeAce, on the demo app's own panel; `app` is what HA's phone app adds. */
function inHa(app: Record<string, unknown> = {}) {
  const page = {
    CustomEvent,
    navigator: {},
    location: { pathname: "/d47481fc_homeace_studio_demo" },
    matchMedia: () => ({ matches: false }),
    history: { pushState: (_: unknown, __: string, path: string) => visited.push(path) },
    dispatchEvent: () => true,
    ...app,
  };
  vi.mocked(haWindow).mockReturnValue(page as unknown as ReturnType<typeof haWindow>);
}

function setup() {
  const wrapper = mount(DemoNote, {
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });
  const mark = () => wrapper.get(".demo-note__mark");
  const dialog = () => wrapper.find("[role=dialog]");
  const realLink = () => wrapper.find("[role=dialog] a.btn--primary");

  return { wrapper, mark, dialog, realLink };
}

describe("DemoNote", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    visited.length = 0;
    inHa();
  });
  afterEach(() => vi.mocked(haWindow).mockReset());

  it("never opens by itself; its dot shows until the note was opened once", async () => {
    const first = setup();
    expect(first.dialog().exists()).toBe(false);
    expect(first.mark().text()).toBe("Demo");
    expect(first.wrapper.find(".demo-note__dot").exists()).toBe(true);

    await first.mark().trigger("click");
    expect(first.dialog().text()).toContain("Nichts davon landet in deinem Home Assistant.");
    expect(first.wrapper.find(".demo-note__dot").exists()).toBe(false);

    expect(setup().wrapper.find(".demo-note__dot").exists()).toBe(false);
  });

  it("links to the real app's page, with the repository's ID of its own page", async () => {
    const { mark, realLink } = setup();
    await mark().trigger("click");

    expect(realLink().attributes()).toMatchObject({ href: REAL_PAGE, target: "_blank" });
    expect(realLink().text()).toBe("Echte App ansehen");
  });

  it("goes there in the same window in HA's app", async () => {
    inHa({ externalApp: {} });
    const { mark, realLink, dialog } = setup();
    await mark().trigger("click");

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    realLink().element.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(visited).toEqual([REAL_PAGE]);
    await Promise.resolve();
    expect(dialog().exists()).toBe(false);
  });

  it("leaves the link out where the page is not the demo app's", async () => {
    vi.mocked(haWindow).mockReturnValue(null);
    const { mark, realLink, dialog } = setup();
    await mark().trigger("click");

    expect(dialog().exists()).toBe(true);
    expect(realLink().exists()).toBe(false);
  });
});
