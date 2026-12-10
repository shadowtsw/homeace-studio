import { readFlowForm } from "../config-flow/flow-form";
import {
  buildTemplateCreate,
  buildTemplateOptions,
  checkLockedSettings,
  checkTemplateSettings,
  keptValuesOf,
  lockedSettingsOf,
  registryDeviceClassOf,
  storedTemplatesOf,
  TemplateSettingsError,
  templateSettingsOf,
} from "./template-form";

/** HA's options form of a template sensor, as its REST answer has it. */
const SENSOR_FORM = readFlowForm({
  type: "form",
  step_id: "sensor",
  data_schema: [
    {
      name: "state",
      required: true,
      selector: { template: {} },
      description: { suggested_value: "{{ 1 }}" },
    },
    { name: "device_class", required: false, selector: { device_class: {} } },
    {
      name: "state_class",
      required: false,
      selector: { state_class: {} },
      description: { suggested_value: "measurement" },
    },
    { name: "unit_of_measurement", required: false, selector: { unit_of_measurement: {} } },
    {
      name: "device_id",
      required: false,
      selector: { device: {} },
      description: { suggested_value: "dev1" },
    },
    {
      name: "additional_options",
      type: "expandable",
      required: false,
      schema: [
        {
          name: "availability",
          required: false,
          selector: { template: {} },
          description: { suggested_value: "{{ true }}" },
        },
      ],
    },
  ],
});

const fails = (work: () => unknown): TemplateSettingsError => {
  try {
    work();
  } catch (error) {
    if (error instanceof TemplateSettingsError) return error;
    throw error;
  }
  throw new Error("not refused");
};

describe("template form", () => {
  it("reads the settings, the templates of every field and section", () => {
    expect(templateSettingsOf({ form: SENSOR_FORM, kind: "sensor" })).toEqual({
      state: "{{ 1 }}",
      deviceClass: null,
      stateClass: "measurement",
      unit: null,
    });
    expect(storedTemplatesOf(SENSOR_FORM)).toEqual([
      { field: "state", template: "{{ 1 }}" },
      { field: "availability", template: "{{ true }}" },
    ]);
  });

  it("sends every field back, the unchanged ones as HA has them, a cleared one not at all", () => {
    const options = buildTemplateOptions({
      form: SENSOR_FORM,
      settings: { state: "{{ 2 }}", deviceClass: null, stateClass: null, unit: "W" },
    });

    expect(options).toEqual({
      state: "{{ 2 }}",
      unit_of_measurement: "W",
      device_id: "dev1",
      additional_options: { availability: "{{ true }}" },
    });
  });

  it("keeps device and section for a copy, never name or known fields", () => {
    expect(keptValuesOf(SENSOR_FORM)).toEqual({
      device_id: "dev1",
      additional_options: { availability: "{{ true }}" },
    });
  });

  it("creates with the name and the checked settings", () => {
    const form = readFlowForm({
      type: "form",
      step_id: "binary_sensor",
      data_schema: [
        { name: "name", required: true, selector: { text: {} } },
        { name: "state", required: true, selector: { template: {} } },
        { name: "device_class", required: false, selector: { device_class: {} } },
        { name: "must_have", required: true, selector: { text: {} } },
      ],
    });

    expect(
      fails(() =>
        buildTemplateCreate({
          form,
          name: "Kalt",
          settings: { state: "{{ 1 }}", deviceClass: null },
        }),
      ).reason,
    ).toBe("onlyInHa");
  });

  it("checks units and state classes against the device class, like HA", () => {
    const current = { state: "{{ 1 }}", deviceClass: null, stateClass: null, unit: null };
    const check = (settings: Record<string, unknown>) =>
      checkTemplateSettings({ kind: "sensor", settings, current });

    expect(check({ deviceClass: "temperature", unit: "°C" }).unit).toBe("°C");
    expect(fails(() => check({ deviceClass: "temperature", unit: "W" })).reason).toBe("unit");
    expect(fails(() => check({ deviceClass: "temperature" })).reason).toBe("unit");
    expect(fails(() => check({ deviceClass: "enum", stateClass: "total" })).reason).toBe(
      "stateClass",
    );
    expect(check({ deviceClass: "monetary", unit: "EUR", stateClass: "total" }).unit).toBe("EUR");
    expect(check({ unit: "Stück" }).unit).toBe("Stück");
    expect(fails(() => check({ unit: "a\u0007" })).reason).toBe("format");
    expect(fails(() => check({ deviceClass: "made_up" })).reason).toBe("format");
    expect(fails(() => check({ state: "" })).reason).toBe("empty");
    expect(fails(() => check({ state: "x".repeat(10_001) })).reason).toBe("tooLong");
  });

  it("takes left out and undefined settings as unchanged", () => {
    const current = { state: "{{ 1 }}", deviceClass: "power", stateClass: null, unit: "W" };

    expect(
      checkTemplateSettings({ kind: "sensor", settings: { unit: undefined }, current }),
    ).toEqual(current);
  });
});

/** HA 2025.8 to 2026.4: a binary sensor's options dialog has no device class. */
const OLD_BINARY_FORM = readFlowForm({
  type: "form",
  step_id: "binary_sensor",
  data_schema: [
    {
      name: "state",
      required: true,
      selector: { template: {} },
      description: { suggested_value: "{{ 3 < 15 }}" },
    },
    { name: "device_id", required: false, selector: { device: {} } },
  ],
});

describe("settings HA's options dialog has no field for", () => {
  it("names the binary sensor's device class locked when the dialog lacks it", () => {
    expect(lockedSettingsOf({ form: OLD_BINARY_FORM, kind: "binary_sensor" })).toEqual([
      "deviceClass",
    ]);
    expect(lockedSettingsOf({ form: SENSOR_FORM, kind: "sensor" })).toEqual([]);
  });

  it("reads a locked device class from HA's own data, not as none", () => {
    expect(
      templateSettingsOf({
        form: OLD_BINARY_FORM,
        kind: "binary_sensor",
        locked: { deviceClass: "cold" },
      }),
    ).toEqual({ state: "{{ 3 < 15 }}", deviceClass: "cold" });
    expect(templateSettingsOf({ form: OLD_BINARY_FORM, kind: "binary_sensor" }).deviceClass).toBe(
      null,
    );
  });

  it("takes only a device class HA knows for the kind from the registry", () => {
    const of = (originalDeviceClass: unknown): string | null =>
      registryDeviceClassOf({ kind: "binary_sensor", originalDeviceClass });

    expect(of("cold")).toBe("cold");
    expect(of("temperature")).toBeNull();
    expect(of({ cold: true })).toBeNull();
    expect(of(null)).toBeNull();
  });

  it("refuses a change to a locked setting, and lets the same value through", () => {
    const current = { state: "{{ 1 }}", deviceClass: "cold" };
    const locked = ["deviceClass"] as const;

    expect(() =>
      checkLockedSettings({ locked, wanted: { ...current, state: "{{ 2 }}" }, current }),
    ).not.toThrow();
    const error = fails(() =>
      checkLockedSettings({ locked, wanted: { ...current, deviceClass: "heat" }, current }),
    );
    expect({ field: error.field, reason: error.reason }).toEqual({
      field: "deviceClass",
      reason: "locked",
    });
    expect(
      fails(() =>
        checkLockedSettings({ locked, wanted: { ...current, deviceClass: null }, current }),
      ).reason,
    ).toBe("locked");
  });

  it("does not send a locked setting with the options dialog", () => {
    const options = buildTemplateOptions({
      form: OLD_BINARY_FORM,
      settings: { state: "{{ 4 < 15 }}", deviceClass: "cold" },
    });

    expect(options).toEqual({ state: "{{ 4 < 15 }}" });
  });
});
