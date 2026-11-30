// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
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

function setup(entityId: string) {
  const wrapper = mount(EntryListRow, {
    props: {
      entry: entry(entityId),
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
