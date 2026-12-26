// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import FolderLink from "../FolderLink.vue";

const mountLink = (path: string | null) =>
  mount(FolderLink, {
    props: { path },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });

describe("FolderLink (Fund 107)", () => {
  it("shows a short path whole, the title names the whole path", () => {
    const link = mountLink("Haus/Küche");
    expect(link.find(".folder-link__text").text()).toBe("Haus / Küche");
    expect(link.attributes("title")).toBe(de.detail.showFolder.replace("{path}", "Haus / Küche"));
    expect(link.find(".mdi-folder-outline").exists()).toBe(true);
  });

  it("keeps the last two folders of a long path; the title keeps all", () => {
    const link = mountLink("Haus/EG/Küche/Licht");
    expect(link.find(".folder-link__text").text()).toBe("… / Küche / Licht");
    expect(link.attributes("title")).toContain("Haus / EG / Küche / Licht");
  });

  it("without a folder it says so and shows the crossed-out folder", () => {
    const link = mountLink(null);
    expect(link.find(".folder-link__text").text()).toBe(de.detail.noFolder);
    expect(link.find(".mdi-folder-off-outline").exists()).toBe(true);
  });

  it("a click sends show; the list symbol is for the eye only", async () => {
    const link = mountLink("Haus");
    await link.trigger("click");
    expect(link.emitted("show")).toHaveLength(1);
    expect(link.find(".folder-link__go").attributes("aria-hidden")).toBe("true");
    expect(link.attributes("data-folder-link")).toBeDefined();
  });
});
