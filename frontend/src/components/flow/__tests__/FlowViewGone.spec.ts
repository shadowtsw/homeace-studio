// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import FlowView from "../FlowView.vue";

function mountView({
  isGone,
  hasError,
  errorText = null,
}: {
  isGone: boolean;
  hasError: boolean;
  errorText?: string | null;
}) {
  return mount(FlowView, {
    props: {
      entityId: "automation.weg",
      flow: null,
      kind: "automation",
      isLoading: false,
      hasError,
      errorText,
      isGone,
      isEditable: false,
      isTechnicalDetailsVisible: false,
      catalog: null,
      areaId: null,
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true },
    },
  });
}

beforeEach(() => setActivePinia(createPinia()));

describe("FlowView, a flow HA does not have any more", () => {
  it("says kindly that it is gone, not that loading failed", () => {
    const view = mountView({ isGone: true, hasError: false });

    expect(view.find(".flow-view__state").text()).toBe(de.flow.gone);
    expect(view.find(".flow-view__state--error").exists()).toBe(false);
  });

  it("still says so when loading failed for another reason", () => {
    const view = mountView({ isGone: false, hasError: true });

    expect(view.find(".flow-view__state--error").text()).toBe(de.flow.failed);
  });

  it("names the reason instead when it is known (HA answer too large)", () => {
    const view = mountView({ isGone: false, hasError: true, errorText: "Zu groß." });

    expect(view.find(".flow-view__state--error").text()).toBe("Zu groß.");
  });
});
