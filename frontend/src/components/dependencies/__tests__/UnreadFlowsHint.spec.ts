// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import { i18n } from "@/i18n";

import UnreadFlowsHint from "../UnreadFlowsHint.vue";

const mountWith = (unread: { entityId: string; name: string; isFailed?: true }[]) =>
  mount(UnreadFlowsHint, { props: { unread }, global: { plugins: [i18n] } });

// Funde 2 and 3 of the counter-review of Session 154: a read that failed was called "outside
// automations.yaml", and three lists of users did not name the unread flows at all
describe("UnreadFlowsHint", () => {
  it("says nothing when HomeAce could read every disabled flow", () => {
    expect(mountWith([]).find(".unread-hint").exists()).toBe(false);
  });

  it("names the flows in no file Home Assistant hands out", () => {
    const wrapper = mountWith([{ entityId: "automation.pack", name: "Paket" }]);

    expect(wrapper.get("[data-deps-unread]").text()).toContain("„Paket“");
    expect(wrapper.get("[data-deps-unread]").text()).toContain("außerhalb von automations.yaml");
    expect(wrapper.find("[data-deps-read-failed]").exists()).toBe(false);
  });

  it("says another reason for those Home Assistant did not hand out this time", () => {
    const wrapper = mountWith([
      { entityId: "automation.pack", name: "Paket" },
      { entityId: "automation.slow", name: "Langsam", isFailed: true },
    ]);

    expect(wrapper.get("[data-deps-unread]").text()).not.toContain("Langsam");
    expect(wrapper.get("[data-deps-read-failed]").text()).toContain("„Langsam“");
    expect(wrapper.get("[data-deps-read-failed]").text()).not.toContain("automations.yaml");
  });
});
