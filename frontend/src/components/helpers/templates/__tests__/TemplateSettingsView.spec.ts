// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import SaveFooter from "@/components/common/SaveFooter.vue";
import FormulaResult from "@/components/flow/FormulaResult.vue";
import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { fetchTemplate, saveTemplate, type TemplateView } from "@/services/templateHelpersService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

import TemplateFields from "../TemplateFields.vue";
import TemplateSettingsView from "../TemplateSettingsView.vue";

vi.mock("@/services/entriesService", () => ({
  fetchEntries: vi.fn<() => Promise<never[]>>(() => Promise.resolve([])),
}));
vi.mock("@/services/templateHelpersService", () => ({
  fetchTemplate: vi.fn<(entityId: string) => Promise<TemplateView>>(),
  saveTemplate: vi.fn<(options: { entityId: string }) => Promise<TemplateView>>(),
  fetchTemplateWords: vi.fn<() => Promise<unknown>>(() =>
    Promise.resolve({
      fields: { state: "Zustand", device_id: "Gerät", value_template: "Wert" },
      kinds: { sensor: "Sensor", switch: "Schalter" },
      deviceClasses: { sensor: {}, binary_sensor: {} },
      stateClasses: {},
    }),
  ),
}));
vi.mock("@/services/templatesService", () => ({
  renderTemplate: vi.fn<() => Promise<unknown>>(() =>
    Promise.resolve({ result: "12", entities: [], watchesAll: false }),
  ),
}));

const SURPLUS: TemplateView = {
  kind: "sensor",
  isEditable: true,
  settings: { state: "{{ 1 }}", deviceClass: "power", stateClass: "measurement", unit: "W" },
  lockedSettings: [],
  templates: [{ field: "state", template: "{{ 1 }}" }],
  device: { id: "d1", name: "Wechselrichter" },
};
const WALLBOX: TemplateView = {
  kind: "switch",
  isEditable: false,
  settings: null,
  lockedSettings: [],
  templates: [{ field: "value_template", template: "{{ is_state('switch.wallbox', 'on') }}" }],
  device: null,
};
/** On HA before 2026.5: the options dialog has no device class, HA keeps the one it was created with. */
const TOO_COLD_OLD_HA: TemplateView = {
  kind: "binary_sensor",
  isEditable: true,
  settings: { state: "{{ 3 < 15 }}", deviceClass: "cold" },
  lockedSettings: ["deviceClass"],
  templates: [{ field: "state", template: "{{ 3 < 15 }}" }],
  device: null,
};
const entryOf = (entityId: string): Entry =>
  ({ entityId, name: entityId, isTemplateHelper: true, labels: [] }) as unknown as Entry;

function setUp(entityId: string) {
  return mount(TemplateSettingsView, {
    props: { entry: entryOf(entityId), isTechnicalDetailsVisible: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: { teleport: true, FormulaEditor: true, FormulaResult: true },
    },
  });
}

beforeEach(() => {
  setActivePinia(createPinia());
  useStudioStore().selectEntry("sensor.solar_surplus");
  vi.mocked(fetchTemplate).mockImplementation((entityId) =>
    Promise.resolve(
      { "switch.wallbox_charging": WALLBOX, "binary_sensor.too_cold": TOO_COLD_OLD_HA }[entityId] ??
        SURPLUS,
    ),
  );
  vi.mocked(saveTemplate).mockReset();
});

describe("TemplateSettingsView: sensor and binary sensor are changed here (0.17 K4)", () => {
  it("shows the kind, the device and the fields; nothing to save until something changes", async () => {
    const wrapper = setUp("sensor.solar_surplus");
    await flushPromises();

    expect(wrapper.find("[data-template-kind]").text()).toContain("Sensor");
    expect(wrapper.find("[data-template-device]").text()).toContain("Wechselrichter");
    expect(wrapper.findComponent(TemplateFields).props("kind")).toBe("sensor");
    expect(wrapper.findComponent(SaveFooter).exists()).toBe(false);
  });

  it("saves the changed settings and keeps HA's answer", async () => {
    const saved = { ...SURPLUS, settings: { ...SURPLUS.settings!, unit: "kW" } };
    vi.mocked(saveTemplate).mockResolvedValue(saved);
    const wrapper = setUp("sensor.solar_surplus");
    await flushPromises();

    wrapper.findComponent(TemplateFields).vm.$emit("update:modelValue", saved.settings);
    await flushPromises();
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    expect(saveTemplate).toHaveBeenCalledWith({
      entityId: "sensor.solar_surplus",
      settings: saved.settings,
      base: SURPLUS.settings,
    });
    expect(wrapper.findComponent(SaveFooter).exists()).toBe(false);
    expect(useDraftsStore().templates["sensor.solar_surplus"]).toBeUndefined();
  });

  it("names a unit the device class does not take and saves nothing", async () => {
    const wrapper = setUp("sensor.solar_surplus");
    await flushPromises();

    wrapper
      .findComponent(TemplateFields)
      .vm.$emit("update:modelValue", { ...SURPLUS.settings, unit: "°C" });
    await flushPromises();
    const footer = wrapper.findComponent(SaveFooter);
    expect(footer.props("blockedBy")).toBe(de.helperSettings.fixFirst);
    footer.vm.$emit("save");
    await flushPromises();

    expect(saveTemplate).not.toHaveBeenCalled();
  });

  it("names a free unit the backend would refuse before the click (review 0.17, 9a)", async () => {
    const wrapper = setUp("sensor.solar_surplus");
    await flushPromises();

    wrapper.findComponent(TemplateFields).vm.$emit("update:modelValue", {
      ...SURPLUS.settings,
      deviceClass: null,
      stateClass: null,
      unit: "x".repeat(33),
    });
    await flushPromises();

    expect(wrapper.findComponent(SaveFooter).props("blockedBy")).toBe(de.helperSettings.fixFirst);
    expect(wrapper.text()).toContain("Die Maßeinheit darf höchstens 32 Zeichen haben");
  });

  it("keeps the edits when another entry is opened and comes back", async () => {
    const wrapper = setUp("sensor.solar_surplus");
    await flushPromises();
    const changed = { ...SURPLUS.settings!, state: "{{ 2 }}" };
    wrapper.findComponent(TemplateFields).vm.$emit("update:modelValue", changed);
    await flushPromises();

    await wrapper.setProps({ entry: entryOf("switch.wallbox_charging") });
    await flushPromises();
    await wrapper.setProps({ entry: entryOf("sensor.solar_surplus") });
    await flushPromises();

    expect(wrapper.findComponent(TemplateFields).props("modelValue")).toEqual(changed);
    expect(wrapper.findComponent(SaveFooter).exists()).toBe(true);
  });
});

describe("TemplateSettingsView: a setting HA does not let change after creating", () => {
  it("shows the device class locked with the reason, like the area named by its device", async () => {
    const wrapper = setUp("binary_sensor.too_cold");
    await flushPromises();

    const locked = wrapper.get("[data-template-device-class]");
    expect(locked.element.tagName).toBe("BUTTON");
    expect(locked.attributes("disabled")).toBeDefined();
    expect(locked.text()).not.toBe("");
    expect(locked.find(".mdi-lock-outline").exists()).toBe(true);
    expect(wrapper.text()).toContain(de.templateHelper.lockedInHa);
  });

  it("still saves the formula, with the device class as HA has it", async () => {
    const saved = { ...TOO_COLD_OLD_HA, settings: { state: "{{ true }}", deviceClass: "cold" } };
    vi.mocked(saveTemplate).mockResolvedValue(saved);
    const wrapper = setUp("binary_sensor.too_cold");
    await flushPromises();

    wrapper.findComponent(TemplateFields).vm.$emit("update:modelValue", saved.settings);
    await flushPromises();
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    expect(saveTemplate).toHaveBeenCalledWith({
      entityId: "binary_sensor.too_cold",
      settings: { state: "{{ true }}", deviceClass: "cold" },
      base: TOO_COLD_OLD_HA.settings,
    });
  });
});

describe("TemplateSettingsView: the other kinds are read here, changed in HA", () => {
  it("says so and shows each formula with its result now, without replacing", async () => {
    const wrapper = setUp("switch.wallbox_charging");
    await flushPromises();

    expect(wrapper.find("[data-template-only-in-ha]").text()).toBe(de.templateHelper.onlyInHa);
    expect(wrapper.find("[data-template-kind]").text()).toContain("Schalter");
    expect(wrapper.find("[data-template-device]").text()).toContain("Kein Gerät");
    const stored = wrapper.find('[data-template-stored="value_template"]');
    expect(stored.text()).toContain("Wert");
    expect(stored.find("pre").text()).toBe("{{ is_state('switch.wallbox', 'on') }}");
    expect(wrapper.findComponent(FormulaResult).props()).toMatchObject({
      template: WALLBOX.templates[0]!.template,
      canReplace: false,
    });
    expect(wrapper.findComponent(TemplateFields).exists()).toBe(false);
  });
});

describe("TemplateSettingsView: back to a helper while it saves (0.17.0, Session 27)", () => {
  it("waits for the save, so HA's settings from before it never show", async () => {
    const kw: TemplateView = { ...SURPLUS, settings: { ...SURPLUS.settings!, unit: "kW" } };
    useDraftsStore().keepTemplate({
      entityId: "sensor.solar_surplus",
      saved: SURPLUS.settings!,
      value: kw.settings!,
    });
    let endSave!: (view: TemplateView) => void;
    vi.mocked(saveTemplate).mockImplementation(() => new Promise((resolve) => (endSave = resolve)));
    const wrapper = setUp("sensor.solar_surplus");
    await flushPromises();

    // The helper saves "kW"; the user goes to another one and back while the save runs
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    await wrapper.setProps({ entry: entryOf("switch.wallbox_charging") });
    await flushPromises();
    const loads: ((view: TemplateView) => void)[] = [];
    vi.mocked(fetchTemplate).mockImplementation(
      () => new Promise((resolve) => loads.push(resolve)),
    );
    await wrapper.setProps({ entry: entryOf("sensor.solar_surplus") });
    await flushPromises();

    // Nothing is asked until the save ends; then HA has "kW"
    expect(loads).toHaveLength(0);
    endSave(kw);
    await flushPromises();
    loads[0]?.(kw);
    await flushPromises();

    expect(wrapper.findComponent(TemplateFields).props("modelValue")).toMatchObject({ unit: "kW" });
    expect(wrapper.findComponent(SaveFooter).exists()).toBe(false);
  });
});

describe("TemplateSettingsView: changed in HA meanwhile (0.17.0, Session 27)", () => {
  it("saves nothing, shows HA's settings with the footer note, keeps the edits; saving again overwrites", async () => {
    const edited = { ...SURPLUS.settings!, unit: "kW" };
    const inHa: TemplateView = { ...SURPLUS, settings: { ...SURPLUS.settings!, state: "{{ 2 }}" } };
    const wrapper = setUp("sensor.solar_surplus");
    await flushPromises();
    wrapper.findComponent(TemplateFields).vm.$emit("update:modelValue", edited);
    await flushPromises();

    // Someone changed the formula in HA's dialog meanwhile
    vi.mocked(fetchTemplate).mockResolvedValueOnce(inHa);
    vi.mocked(saveTemplate).mockRejectedValueOnce(
      new ApiError("FLOW_CHANGED_IN_HA", 409, { params: { entityId: "sensor.solar_surplus" } }),
    );
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    expect(vi.mocked(saveTemplate)).toHaveBeenLastCalledWith(
      expect.objectContaining({ base: SURPLUS.settings }),
    );
    expect(wrapper.findComponent(SaveFooter).props("note")).toBe(de.save.remoteChanged);
    expect(wrapper.findComponent(TemplateFields).props("modelValue")).toEqual(edited);
    expect(useToastStore().toasts).toEqual([]);

    vi.mocked(saveTemplate).mockResolvedValueOnce({ ...inHa, settings: edited });
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(vi.mocked(saveTemplate)).toHaveBeenLastCalledWith(
      expect.objectContaining({ settings: edited, base: inHa.settings }),
    );
  });
});

describe("TemplateSettingsView: edited on while saving (0.17.1, review finding 2)", () => {
  it("the newer formula stays in the form, unsaved, on the saved settings", async () => {
    const ID = "sensor.solar_surplus";
    const settingsWith = (state: string) => ({ ...SURPLUS.settings!, state });
    let endSave!: (view: TemplateView) => void;
    vi.mocked(saveTemplate).mockImplementation(() => new Promise((resolve) => (endSave = resolve)));
    const wrapper = setUp(ID);
    await flushPromises();
    const fields = () => wrapper.findComponent(TemplateFields);
    fields().vm.$emit("update:modelValue", settingsWith("{{ 2 }}"));
    await flushPromises();
    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();

    fields().vm.$emit("update:modelValue", settingsWith("{{ 3 }}"));
    await flushPromises();
    endSave({ ...SURPLUS, settings: settingsWith("{{ 2 }}") });
    await flushPromises();

    expect(fields().props("modelValue")).toEqual(settingsWith("{{ 3 }}"));
    expect(useDraftsStore().templates[ID]).toMatchObject({
      base: settingsWith("{{ 2 }}"),
      value: settingsWith("{{ 3 }}"),
    });
    expect(wrapper.findComponent(SaveFooter).props("note")).toBeNull();

    wrapper.findComponent(SaveFooter).vm.$emit("save");
    await flushPromises();
    expect(vi.mocked(saveTemplate)).toHaveBeenLastCalledWith({
      entityId: ID,
      settings: settingsWith("{{ 3 }}"),
      base: settingsWith("{{ 2 }}"),
    });
  });
});
