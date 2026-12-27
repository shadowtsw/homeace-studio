// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { Label } from "@/types/entry";

import LabelEditForm from "../LabelEditForm.vue";

const evening: Label = { labelId: "abend", name: "Abend", icon: null, color: null };
const other: Label = { labelId: "licht", name: "Licht", icon: null, color: null };

beforeEach(() => setActivePinia(createPinia()));

function mountForm(labels: Label[]) {
  return mount(LabelEditForm, {
    props: { label: evening, labels, entryCount: 0, isBusy: false },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("LabelEditForm: „gibt es schon“ hint", () => {
  it("stays quiet while the rename is saved and the list already holds the new name", async () => {
    const wrapper = mountForm([evening, other]);

    await wrapper.find("input").setValue("Nacht");
    await wrapper.find("form").trigger("submit");
    expect(wrapper.emitted("save")).toHaveLength(1);

    // The save went through and the labels were reloaded; the form is still on screen.
    await wrapper.setProps({
      isBusy: true,
      label: evening,
      labels: [{ ...evening, name: "Nacht" }, other],
    });

    expect(wrapper.text()).not.toContain(de.labels.nameTaken.replace("{name}", "Nacht"));
  });

  it("reports a name another label has", async () => {
    const wrapper = mountForm([evening, other]);

    await wrapper.find("input").setValue("licht");
    await wrapper.find("form").trigger("submit");

    expect(wrapper.text()).toContain(de.labels.nameTaken.replace("{name}", "licht"));
    expect(wrapper.emitted("save")).toBeUndefined();
  });

  it("sends the name only when it changed, so an old name from HA never blocks a new colour", async () => {
    const wrapper = mountForm([evening, other]);

    await wrapper.find(".label-edit__swatch:not(.label-edit__swatch--none)").trigger("click");
    await wrapper.find("form").trigger("submit");

    const [fields] = wrapper.emitted("save")?.[0] ?? [];
    expect(fields).not.toHaveProperty("name");
    expect(fields).toHaveProperty("color");
  });

  it("a name HA keeps with a blank at its edge is not renamed by a new colour", async () => {
    const wrapper = mountForm([{ ...evening, name: "Abend " }, other]);
    await wrapper.setProps({ label: { ...evening, name: "Abend " } });

    await wrapper.find(".label-edit__swatch:not(.label-edit__swatch--none)").trigger("click");
    await wrapper.find("form").trigger("submit");

    const [fields] = wrapper.emitted("save")?.[0] ?? [];
    expect(fields).not.toHaveProperty("name");
  });
});
