// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";

import SaveFooter from "@/components/common/SaveFooter.vue";
import FormulaResult from "@/components/flow/FormulaResult.vue";
import de from "@/locales/de";
import { fetchTemplate, saveTemplate, type TemplateView } from "@/services/templateHelpersService";
import { useDraftsStore } from "@/stores/draftsStore";
import type { Entry } from "@/types/entry";

import TemplateFields from "../TemplateFields.vue";
import TemplateSettingsView from "../TemplateSettingsView.vue";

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
  templates: [{ field: "state", template: "{{ 1 }}" }],
  device: { id: "d1", name: "Wechselrichter" },
};
const WALLBOX: TemplateView = {
  kind: "switch",
  isEditable: false,
  settings: null,
  templates: [{ field: "value_template", template: "{{ is_state('switch.wallbox', 'on') }}" }],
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
  vi.mocked(fetchTemplate).mockImplementation((entityId) =>
    Promise.resolve(entityId === "switch.wallbox_charging" ? WALLBOX : SURPLUS),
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
