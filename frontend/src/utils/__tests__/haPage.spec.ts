import { describe, expect, it } from "vitest";

import {
  goToHaPage,
  isHaApp,
  isHaPage,
  isShowPage,
  realAddonPage,
  type HaPageWindow,
} from "../haPage";

type PageOptions = Partial<HaPageWindow> & { isStandalone?: boolean; isIosApp?: boolean };

function page({ isStandalone = false, isIosApp = false, ...rest }: PageOptions = {}) {
  const visited: string[] = [];
  const events: string[] = [];
  const window = {
    CustomEvent,
    navigator: { standalone: isIosApp },
    matchMedia: (query: string) => ({
      matches: isStandalone && query === "(display-mode: standalone)",
    }),
    history: { pushState: (_: unknown, __: string, path: string) => visited.push(path) },
    dispatchEvent: (event: Event) => events.push(event.type),
    ...rest,
  } as unknown as HaPageWindow;

  return { window, visited, events };
}

describe("haPage", () => {
  it("accepts HA's own pages of automations, scripts and scenes, its list of helpers, nothing else", () => {
    for (const path of [
      "/config/automation/edit/1796044473927",
      "/config/automation/show/automation.x",
      "/config/script/edit/good_night",
      "/config/scene/edit/a%2Fb",
      "/config/helpers",
    ]) {
      expect(isHaPage(path)).toBe(true);
    }
    for (const path of [
      "https://evil.example/config/automation/edit/1",
      "//evil.example/config/automation/edit/1",
      "javascript:alert(1)",
      "/config/automation/edit/",
      "/config/automation/edit/..",
      "/config/automation/edit/1/../../users",
      "/config/automation/edit/1?x=1",
      "/config/users",
      "/config/helpers/",
      "/config/helpers/x",
      "/config/helpers?x=1",
      "",
    ]) {
      expect(isHaPage(path)).toBe(false);
    }
  });

  it("tells a page that only shows from an editor", () => {
    expect(isShowPage("/config/automation/show/automation.x")).toBe(true);
    expect(isShowPage("/config/automation/edit/show")).toBe(false);
  });

  it("knows HA's app and an installed HA, where a new tab would open outside", () => {
    expect(isHaApp(page().window)).toBe(false);
    expect(isHaApp(page({ externalApp: {} }).window)).toBe(true);
    expect(isHaApp(page({ externalAppV2: {} }).window)).toBe(true);
    const webkit = { messageHandlers: { getExternalAuth: {} } };
    expect(isHaApp(page({ webkit }).window)).toBe(true);
    expect(isHaApp(page({ isStandalone: true }).window)).toBe(true);
    expect(isHaApp(page({ isIosApp: true }).window)).toBe(true);
  });

  it("goes there the way HA's own links do", () => {
    const { window, visited, events } = page();

    goToHaPage({ page: window, path: "/config/script/edit/good_night" });

    expect(visited).toEqual(["/config/script/edit/good_night"]);
    expect(events).toEqual(["location-changed"]);
  });

  it("finds the real app's page from the demo app's own page", () => {
    expect(realAddonPage("/d47481fc_homeace_studio_demo")).toBe(
      "/hassio/addon/d47481fc_homeace_studio/info",
    );
    expect(realAddonPage("/hassio/ingress/local_homeace_studio_demo/")).toBe(
      "/hassio/addon/local_homeace_studio/info",
    );
    for (const path of [
      "/d47481fc_homeace_studio",
      "/d47481fc_homeace_studio_demo_x",
      "/x/d47481fc_homeace_studio_demo",
      "//evil.example/a_homeace_studio_demo",
      "/A1_homeace_studio_demo",
      "",
    ]) {
      expect(realAddonPage(path)).toBeNull();
    }
  });
});
