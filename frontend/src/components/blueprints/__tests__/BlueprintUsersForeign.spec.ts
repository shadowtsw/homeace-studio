// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";
import type { OlderUser } from "@/types/versionMark";

import BlueprintUsers from "../BlueprintUsers.vue";

function mountUsers(older: OlderUser[]) {
  return mount(BlueprintUsers, {
    props: { users: ["automation.oben", ...older.map((item) => item.entityId)], older, latest: 3 },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("BlueprintUsers: „Auf Version N umstellen …“ only where this app can move on", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("offers it for someone on an older version this app knows", () => {
    const wrapper = mountUsers([{ entityId: "automation.unten", number: 2 }]);

    expect(wrapper.get("[data-blueprint-move-all]").text()).toBe("Auf Version 3 umstellen …");
  });

  it("not when all of them run on another app's copy (Fund 118); they still show apart", () => {
    const wrapper = mountUsers([{ entityId: "automation.preview", number: 6, isForeign: true }]);

    expect(wrapper.find("[data-blueprint-users-older]").exists()).toBe(true);
    expect(wrapper.find("[data-blueprint-user='automation.preview']").exists()).toBe(true);
    expect(wrapper.find("[data-blueprint-move-all]").exists()).toBe(false);
  });

  it("names another app's number as such in the row: „Version 6 · andere Installation“ (finding 4)", () => {
    useEntriesStore().entries = [
      { entityId: "automation.preview", name: "Preview", kind: "automation", state: "on" },
      { entityId: "automation.unten", name: "Unten", kind: "automation", state: "on" },
    ] as Entry[];
    const wrapper = mountUsers([
      { entityId: "automation.preview", number: 6, isForeign: true },
      { entityId: "automation.unten", number: 2 },
    ]);

    const subOf = (entityId: string) =>
      wrapper.get(`[data-blueprint-user='${entityId}'] small`).text();
    expect(subOf("automation.preview")).toBe("Ohne Ordner · Version 6 · andere Installation");
    expect(subOf("automation.unten")).toBe("Ohne Ordner · Version 2");
    // Someone on an older version this app knows can still move on
    expect(wrapper.find("[data-blueprint-move-all]").exists()).toBe(true);
  });

  it("not for a copy of the newest number: it is no older version (counter-review 235, 1)", () => {
    const wrapper = mountUsers([{ entityId: "automation.rest", number: 3 }]);

    expect(wrapper.find("[data-blueprint-user='automation.rest']").exists()).toBe(true);
    expect(wrapper.find("[data-blueprint-move-all]").exists()).toBe(false);
  });
});
