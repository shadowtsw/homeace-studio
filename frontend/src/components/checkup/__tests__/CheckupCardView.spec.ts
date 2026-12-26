// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { CheckupFinding } from "@/services/checkupService";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useCheckupStore } from "@/stores/checkupStore";

import CheckupCardView from "../CheckupCardView.vue";

const behind: CheckupFinding = {
  key: "behind:automation.a",
  kind: "behind",
  entityId: "automation.a",
  name: "Licht",
  entryKind: "automation",
  refs: [],
  lastTriggered: null,
  isOn: true,
  failedAt: null,
  error: null,
  older: { name: "Bewegungslicht", path: "homeace/motion.yaml", number: 1, latest: 2 },
};

describe("CheckupCardView: an automation on an older version", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("moves this one like its head does, so the dialog says where several go (owner 12.12., c)", async () => {
    useCheckupStore().findings = [behind];
    const versions = useBlueprintVersionsStore();
    const openMove = vi.spyOn(versions, "openMove").mockResolvedValue();
    const wrapper = mount(CheckupCardView, {
      props: { card: "behind", allCategoryPaths: [] },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });

    await wrapper.get("[data-checkup-move]").trigger("click");

    expect(openMove).toHaveBeenCalledWith(
      { domain: "automation", path: "homeace/motion.yaml" },
      ["automation.a"],
      { isFromEntry: true },
    );
  });
});

// Fund 3 of the counter-review of Session 154: the card called a helper unused without a word
// about the disabled flows HomeAce cannot read, while the tab "Abhängigkeiten" named them
describe("CheckupCardView: unused helpers", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const unused: CheckupFinding = {
    ...behind,
    key: "unused:input_boolean.a",
    kind: "unused",
    entityId: "input_boolean.a",
    entryKind: "helper",
    older: undefined,
  };
  const mountCard = () =>
    mount(CheckupCardView, {
      props: { card: "unused", allCategoryPaths: [] },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });

  it("names the disabled flows HomeAce could not read under the list", () => {
    const checkup = useCheckupStore();
    checkup.findings = [unused];
    checkup.unread = [{ entityId: "automation.pack", name: "Paket" }];

    expect(mountCard().get("[data-deps-unread]").text()).toContain("„Paket“");
  });

  it("says nothing of them when no helper is called unused", () => {
    useCheckupStore().unread = [{ entityId: "automation.pack", name: "Paket" }];

    expect(mountCard().find("[data-deps-unread]").exists()).toBe(false);
  });
});
