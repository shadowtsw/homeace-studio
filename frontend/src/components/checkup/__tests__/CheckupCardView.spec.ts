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
