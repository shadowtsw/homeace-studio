// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import SaveFooter from "@/components/common/SaveFooter.vue";
import type { HelperSettings } from "@/constants/helpers";
import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { saveHelperSettings, type HelperSettingsView } from "@/services/helpersService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

import HelperSettingsFields from "../HelperSettingsFields.vue";
import HelperSettingsViewComponent from "../HelperSettingsView.vue";

/** Each answer waits until the test lets it through, like HA taking a moment. */
const answers = new Map<string, (view: HelperSettingsView) => void>();
const saves = new Map<string, (view: HelperSettingsView) => void>();

vi.mock("@/services/entriesService", () => ({
  fetchEntries: vi.fn<() => Promise<never[]>>(() => Promise.resolve([])),
}));
vi.mock("@/services/helpersService", () => ({
  fetchHelperSettings: vi.fn<(entityId: string) => Promise<HelperSettingsView>>(
    (entityId) => new Promise((resolve) => answers.set(entityId, resolve)),
  ),
  saveHelperSettings: vi.fn<(options: { entityId: string }) => Promise<HelperSettingsView>>(
    ({ entityId }) => new Promise((resolve) => saves.set(entityId, resolve)),
  ),
}));

const counter = (initial: number): HelperSettings => ({
  initial,
  step: 1,
  minimum: "",
  maximum: "",
  restore: true,
});
const viewOf = (initial: number): HelperSettingsView => ({
  type: "counter",
  settings: counter(initial),
});
const entryOf = (entityId: string): Entry =>
  ({
    entityId,
    name: entityId,
    domain: "counter",
    isInRegistry: true,
    labels: [],
  }) as unknown as Entry;

beforeEach(() => {
  setActivePinia(createPinia());
  useStudioStore().selectEntry("counter.a");
  answers.clear();
  saves.clear();
});

describe("HelperSettingsView: another helper opened while one saves (review R2)", () => {
  it("never shows or keeps the saved helper's settings in the next one", async () => {
    const drafts = useDraftsStore();
    drafts.keepHelper({ entityId: "counter.a", saved: counter(1), value: counter(5) });
    drafts.keepHelper({ entityId: "counter.b", saved: counter(2), value: counter(7) });
    const wrapper = mount(HelperSettingsViewComponent, {
      props: { entry: entryOf("counter.a"), isTechnicalDetailsVisible: false },
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { teleport: true },
      },
    });
    await flushPromises();
    answers.get("counter.a")?.(viewOf(1));
    await flushPromises();

    // A is saved; B is opened and loaded meanwhile
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    await wrapper.setProps({ entry: entryOf("counter.b") });
    await flushPromises();
    answers.get("counter.b")?.(viewOf(2));
    await flushPromises();
    // The save line under B is about B
    expect(wrapper.findComponent(SaveFooter).props("isSaving")).toBe(false);

    saves.get("counter.a")?.(viewOf(5));
    await flushPromises();

    expect(drafts.helpers["counter.a"]).toBeUndefined();
    expect(drafts.helpers["counter.b"]?.value.initial).toBe(7);

    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(vi.mocked(saveHelperSettings)).toHaveBeenLastCalledWith(
      expect.objectContaining({
        entityId: "counter.b",
        settings: expect.objectContaining({ initial: 7 }),
      }),
    );
  });
});

describe("HelperSettingsView: back to a helper while it saves (0.16.3, Session 27)", () => {
  it("waits for the save, so HA's settings from before it never show", async () => {
    useDraftsStore().keepHelper({ entityId: "counter.a", saved: counter(1), value: counter(5) });
    const wrapper = mount(HelperSettingsViewComponent, {
      props: { entry: entryOf("counter.a"), isTechnicalDetailsVisible: false },
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { teleport: true },
      },
    });
    await flushPromises();
    answers.get("counter.a")?.(viewOf(1));
    await flushPromises();

    // A saves; the user goes to B and back to A while the save runs
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    await wrapper.setProps({ entry: entryOf("counter.b") });
    await flushPromises();
    answers.get("counter.b")?.(viewOf(2));
    await flushPromises();
    answers.clear();
    await wrapper.setProps({ entry: entryOf("counter.a") });
    await flushPromises();

    // Nothing is asked until the save ends; HA answers the saved settings then
    expect(answers.has("counter.a")).toBe(false);
    saves.get("counter.a")?.(viewOf(5));
    await flushPromises();
    answers.get("counter.a")?.(viewOf(5));
    await flushPromises();

    // The form shows the saved settings; the next edit and save keep them
    const fields = wrapper.findComponent(HelperSettingsFields);
    expect(fields.props("modelValue")).toMatchObject({ initial: 5 });
    fields.vm.$emit("update:modelValue", { ...counter(5), step: 2 });
    await flushPromises();
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(vi.mocked(saveHelperSettings)).toHaveBeenLastCalledWith(
      expect.objectContaining({
        entityId: "counter.a",
        settings: expect.objectContaining({ initial: 5 }),
      }),
    );
  });
});

describe("HelperSettingsView: changed in HA meanwhile (0.17.0, Session 27)", () => {
  it("saves nothing, shows HA's settings with the footer note, keeps the edits; saving again overwrites", async () => {
    useDraftsStore().keepHelper({ entityId: "counter.a", saved: counter(1), value: counter(5) });
    const wrapper = mount(HelperSettingsViewComponent, {
      props: { entry: entryOf("counter.a"), isTechnicalDetailsVisible: false },
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { teleport: true },
      },
    });
    await flushPromises();
    answers.get("counter.a")?.(viewOf(1));
    await flushPromises();

    // Someone set the initial value to 3 in HA's dialog meanwhile
    vi.mocked(saveHelperSettings).mockRejectedValueOnce(
      new ApiError("FLOW_CHANGED_IN_HA", 409, { params: { entityId: "counter.a" } }),
    );
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(vi.mocked(saveHelperSettings)).toHaveBeenLastCalledWith(
      expect.objectContaining({ base: counter(1) }),
    );
    answers.get("counter.a")?.(viewOf(3));
    await flushPromises();

    expect(wrapper.findComponent(SaveFooter).props("note")).toBe(de.save.remoteChanged);
    expect(wrapper.findComponent(HelperSettingsFields).props("modelValue")).toMatchObject({
      initial: 5,
    });
    expect(useToastStore().toasts).toEqual([]);

    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(vi.mocked(saveHelperSettings)).toHaveBeenLastCalledWith(
      expect.objectContaining({ settings: counter(5), base: counter(3) }),
    );
  });
});

describe("HelperSettingsView: edited on while saving (0.17.1, review finding 2)", () => {
  const mountCounter = () =>
    mount(HelperSettingsViewComponent, {
      props: { entry: entryOf("counter.a"), isTechnicalDetailsVisible: false },
      global: {
        plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
        stubs: { teleport: true },
      },
    });

  /** The counter at 1 in HA, 5 being saved. */
  async function startSaving() {
    const drafts = useDraftsStore();
    drafts.keepHelper({ entityId: "counter.a", saved: counter(1), value: counter(5) });
    const wrapper = mountCounter();
    await flushPromises();
    answers.get("counter.a")?.(viewOf(1));
    await flushPromises();
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    const fields = () => wrapper.findComponent(HelperSettingsFields);
    return {
      wrapper,
      drafts,
      shown: () => fields().props("modelValue"),
      async edit(initial: number) {
        fields().vm.$emit("update:modelValue", counter(initial));
        await flushPromises();
      },
      async finish() {
        saves.get("counter.a")?.(viewOf(5));
        await flushPromises();
      },
    };
  }

  it("the newer edit stays in the form, unsaved, on the saved settings", async () => {
    const { wrapper, drafts, shown, edit, finish } = await startSaving();
    await edit(7);
    await finish();

    expect(shown()).toEqual(counter(7));
    expect(drafts.helpers["counter.a"]).toMatchObject({ base: counter(5), value: counter(7) });
    expect(wrapper.findComponent(SaveFooter).props("note")).toBeNull();

    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(vi.mocked(saveHelperSettings)).toHaveBeenLastCalledWith(
      expect.objectContaining({ settings: counter(7), base: counter(5) }),
    );
  });

  it("changed back to the old value while saving: that is the newer edit", async () => {
    const { wrapper, drafts, shown, edit, finish } = await startSaving();
    await edit(1);
    await finish();

    expect(shown()).toEqual(counter(1));
    expect(drafts.unsavedIds.has("counter.a")).toBe(true);
    expect(wrapper.findComponent(SaveFooter).exists()).toBe(true);
  });

  it("edited on, then another entry opened: the edit waits on the saved settings", async () => {
    const { wrapper, drafts, edit, finish } = await startSaving();
    await edit(7);
    await wrapper.setProps({ entry: entryOf("counter.b") });
    await finish();

    expect(drafts.helpers["counter.a"]).toMatchObject({ base: counter(5), value: counter(7) });
  });

  it("another tab and back while it saves: the saved settings show, nothing is unsaved", async () => {
    const { wrapper, drafts, finish } = await startSaving();
    answers.clear();
    wrapper.unmount();
    const again = mountCounter();
    await flushPromises();
    // Nothing is asked while HA still has the settings from before the save
    expect(answers.has("counter.a")).toBe(false);
    await finish();
    answers.get("counter.a")?.(viewOf(5));
    await flushPromises();

    expect(again.findComponent(HelperSettingsFields).props("modelValue")).toEqual(counter(5));
    expect(again.findComponent(SaveFooter).exists()).toBe(false);
    expect(drafts.unsavedIds.has("counter.a")).toBe(false);
  });

  it("nothing edited on: nothing is left to save, as before", async () => {
    const { wrapper, drafts, shown, finish } = await startSaving();
    await finish();

    expect(shown()).toEqual(counter(5));
    expect(drafts.unsavedIds.has("counter.a")).toBe(false);
    expect(wrapper.findComponent(SaveFooter).exists()).toBe(false);
  });
});
