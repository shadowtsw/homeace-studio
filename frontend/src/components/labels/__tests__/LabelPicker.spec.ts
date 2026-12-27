// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { Label } from "@/types/entry";

import LabelPicker from "../LabelPicker.vue";

const label = (labelId: string): Label => ({ labelId, name: labelId, icon: null, color: null });
const FULL = "Höchstens 50 Labels pro Eintrag.";

beforeEach(() => setActivePinia(createPinia()));
afterEach(() => document.body.replaceChildren());

function mountPicker({
  addBlockedBy,
  labels = [label("licht"), label("abend")],
  checkedIds = ["licht"],
  labelCountInHa,
}: {
  addBlockedBy?: (labelId: string | null) => string | null;
  labels?: Label[];
  checkedIds?: string[];
  labelCountInHa?: number;
} = {}) {
  const field = document.createElement("div");
  document.body.append(field);
  return mount(LabelPicker, {
    attachTo: document.body,
    props: { field, labels, checkedIds, counts: {}, isBusy: false, addBlockedBy, labelCountInHa },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

const rows = (wrapper: ReturnType<typeof mountPicker>) => wrapper.findAll(".label-picker__pick");

describe("LabelPicker: at the label limit, adding says why before anything is sent", () => {
  it("dims the labels that would be added, and a click shows the reason instead of adding", async () => {
    const wrapper = mountPicker({ addBlockedBy: () => FULL });
    const [ticked, unticked] = rows(wrapper);

    expect(unticked?.classes()).toContain("btn--dimmed");
    expect(unticked?.attributes("aria-disabled")).toBe("true");
    expect(unticked?.attributes("title")).toBe(FULL);
    expect(ticked?.classes()).not.toContain("btn--dimmed");

    await unticked?.trigger("click");

    expect(wrapper.emitted("toggle")).toBeUndefined();
    expect(wrapper.find("[data-blocked-reason]").text()).toBe(FULL);
  });

  it("taking a label away always works, and the reason goes", async () => {
    const wrapper = mountPicker({ addBlockedBy: () => FULL });
    const [ticked, unticked] = rows(wrapper);
    await unticked?.trigger("click");

    await ticked?.trigger("click");

    expect(wrapper.emitted("toggle")).toEqual([["licht"]]);
    expect(wrapper.find("[data-blocked-reason]").exists()).toBe(false);
  });

  it("a new label from the search is dimmed too", async () => {
    const wrapper = mountPicker({ addBlockedBy: () => FULL });
    await wrapper.find("input").setValue("Neu");
    const create = wrapper.find(".label-picker__create");

    expect(create.classes()).toContain("btn--dimmed");
    await create.trigger("click");

    expect(wrapper.emitted("create")).toBeUndefined();
    expect(wrapper.find("[data-blocked-reason]").text()).toBe(FULL);
  });

  it("one entry's picker (forms, a new flow) blocks adding at 50 ticked labels by itself", async () => {
    const ticked = Array.from({ length: 50 }, (_, index) => label(`l${index}`));
    const wrapper = mountPicker({
      labels: [...ticked, label("neu")],
      checkedIds: ticked.map((item) => item.labelId),
    });
    const all = rows(wrapper);

    expect(all.at(-1)?.classes()).toContain("btn--dimmed");
    expect(all[0]?.classes()).not.toContain("btn--dimmed");
    await all.at(-1)?.trigger("click");
    expect(wrapper.emitted("toggle")).toBeUndefined();
    expect(wrapper.find("[data-blocked-reason]").text()).toBe(FULL);

    await all[0]?.trigger("click");
    expect(wrapper.emitted("toggle")).toEqual([["l0"]]);
  });

  it("a form with 60 labels from HA: two taken away, one of them goes back, a third does not", async () => {
    const fromHa = Array.from({ length: 60 }, (_, index) => label(`l${index}`));
    const wrapper = mountPicker({
      labels: fromHa,
      checkedIds: fromHa.slice(2).map((item) => item.labelId),
      labelCountInHa: 60,
    });

    const [first, second] = rows(wrapper);
    expect(first?.classes()).not.toContain("btn--dimmed");
    await first?.trigger("click");
    expect(wrapper.emitted("toggle")).toEqual([["l0"]]);

    await wrapper.setProps({ checkedIds: fromHa.slice(1).map((item) => item.labelId) });
    expect(second?.classes()).not.toContain("btn--dimmed");

    await wrapper.setProps({ checkedIds: fromHa.map((item) => item.labelId) });
    await wrapper.find("input").setValue("Neu");
    expect(wrapper.find(".label-picker__create").classes()).toContain("btn--dimmed");
  });

  it("adds as before below the limit", async () => {
    const wrapper = mountPicker();
    const [, unticked] = rows(wrapper);

    expect(unticked?.classes()).not.toContain("btn--dimmed");
    expect(wrapper.text()).toContain(de.labels.footer);
    await unticked?.trigger("click");

    expect(wrapper.emitted("toggle")).toEqual([["abend"]]);
  });
});
