// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEditorStore } from "@/stores/editorStore";
import type { Flow } from "@/types/editor";
import type { Entry } from "@/types/entry";

import EntryEditForm from "../EntryEditForm.vue";

const SCRIPT = "script.flur_aus";
const entry = {
  entityId: SCRIPT,
  name: "Eingang aus",
  kind: "script",
  domain: "script",
  icon: null,
  labels: [],
  area: null,
} as unknown as Entry;
const flow: Flow = {
  entityId: SCRIPT,
  kind: "script",
  config: { alias: "Flur aus", sequence: [] },
  entityNames: {},
  isEditable: true,
};

function hint(): string {
  const wrapper = mount(EntryEditForm, {
    props: { entry, labels: [], fallbackIcon: "mdi:script-text", isBusy: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { IconField: true, LabelPicker: true },
    },
  });
  return wrapper.find(".form-field__hint").exists() ? wrapper.find(".form-field__hint").text() : "";
}

beforeEach(() => setActivePinia(createPinia()));

describe("EntryEditForm: the name field says before saving when the file keeps its name (Fund 104)", () => {
  it("says nothing when HomeAce writes the name into scripts.yaml too", () => {
    useEditorStore().flow = flow;

    expect(hint()).toBe("");
  });

  it("names the YAML file elsewhere and the name that stays there", () => {
    useEditorStore().flow = { ...flow, isEditable: false };

    expect(hint()).toContain("Steht nicht in automations.yaml bzw. scripts.yaml");
    expect(hint()).toContain("„Flur aus“");
  });

  it("gives the large number as the reason when the flow is in scripts.yaml but read-only", () => {
    useEditorStore().flow = { ...flow, isEditable: false, hasUnsafeNumber: true };

    expect(hint()).toContain("sehr große Zahl ohne Anführungszeichen");
    expect(hint()).not.toContain("Steht nicht in");
  });

  it("says nothing for another entry's flow", () => {
    useEditorStore().flow = { ...flow, entityId: "script.other", isEditable: false };

    expect(hint()).toBe("");
  });
});
