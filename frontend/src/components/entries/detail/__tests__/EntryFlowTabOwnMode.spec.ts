// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEditorStore } from "@/stores/editorStore";
import type { Flow } from "@/types/editor";
import type { Entry } from "@/types/entry";

import EntryFlowTab from "../EntryFlowTab.vue";

const entry = { entityId: "automation.office_climate", kind: "automation" } as Entry;

function flowFrom(extra: Partial<Flow>): Flow {
  return {
    entityId: entry.entityId,
    kind: "automation",
    config: { mode: "parallel" },
    entityNames: {},
    isEditable: false,
    blueprint: "demo/room_climate.yaml",
    ...extra,
  };
}

function mountTab() {
  return mount(EntryFlowTab, {
    props: { entry, displayFlow: null, catalog: null, isTechnicalDetailsVisible: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { BatteryHint: true, RunOverlayBar: true, FlowView: true, BlueprintValuesView: true },
    },
  });
}

beforeEach(() => setActivePinia(createPinia()));

describe("EntryFlowTab, an automation from a blueprint (0.17.0 demo finding 2)", () => {
  it("hands its own mode beside the blueprint to the values view", () => {
    useEditorStore().flow = flowFrom({ ownMode: "parallel" });

    const values = mountTab().findComponent({ name: "BlueprintValuesView" });

    expect(values.props("ownMode")).toBe("parallel");
  });

  it("hands none when the mode is the blueprint's (the filled-in config cannot tell)", () => {
    useEditorStore().flow = flowFrom({});

    const values = mountTab().findComponent({ name: "BlueprintValuesView" });

    expect(values.props("ownMode")).toBeNull();
  });
});
