// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import EntryDetailHeader from "../EntryDetailHeader.vue";

const entryIn = (categoryPath: string | null): Entry =>
  ({
    entityId: "automation.licht",
    kind: "automation",
    name: "Licht an",
    icon: null,
    categoryPath,
    isInRegistry: true,
    isDisabled: false,
  }) as unknown as Entry;

function mountHeader(categoryPath: string | null) {
  return mount(EntryDetailHeader, {
    props: { entry: entryIn(categoryPath), isTechnicalDetailsVisible: false, isBusy: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { AppIcon: true, EntryNameInput: true, SwitchToggle: true },
    },
  });
}

describe("EntryDetailHeader: the folder link under the title (Fund 107)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("stands after the title, no longer in the line above it", async () => {
    const wrapper = mountHeader("Haus/Küche");
    const link = wrapper.find("[data-folder-link]");
    expect(link.exists()).toBe(true);
    expect(wrapper.find(".entry-detail-header__kind [data-folder-link]").exists()).toBe(false);
    expect(wrapper.find("h1").element.compareDocumentPosition(link.element)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    await link.trigger("click");
    expect(wrapper.emitted("showFolder")).toEqual([["Haus/Küche"]]);
  });

  it("without a folder the link says so and leads to “Ohne Kategorie” (null)", async () => {
    const wrapper = mountHeader(null);
    const link = wrapper.find("[data-folder-link]");
    expect(link.text()).toBe(de.detail.noFolder);
    await link.trigger("click");
    expect(wrapper.emitted("showFolder")).toEqual([[null]]);
  });
});

describe("EntryDetailHeader: same name twice (0.17.3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const active = (entityId: string, name: string) => ({ entityId, name }) as EntityOption;
  const idLine = () => mountHeader(null).find(".entry-detail-header__entity-id");

  it("shows the ID under the title without technical details when another has the name", () => {
    useLookupsStore().entities = [
      active("automation.licht", "Licht an"),
      active("automation.licht_2", "Licht an"),
    ];

    expect(idLine().text()).toBe("automation.licht");
  });

  it("shows none for a name of its own", () => {
    useLookupsStore().entities = [active("automation.licht", "Licht an")];

    expect(idLine().exists()).toBe(false);
  });
});
