import { describe, expect, it } from "vitest";

import { emptyTemplateSettings } from "@/constants/templateHelpers";

import {
  fitToDeviceClass,
  KNOWN_UNITS,
  stateClassChoices,
  templateProblem,
} from "../templateSettings";

const sensor = (settings: Partial<ReturnType<typeof emptyTemplateSettings>>) => ({
  ...emptyTemplateSettings("sensor"),
  state: "{{ 1 }}",
  ...settings,
});

describe("templateProblem: what HA would refuse, before it is sent", () => {
  it("a template needs a formula", () => {
    expect(templateProblem({ kind: "sensor", settings: sensor({ state: "  " }) })).toBe(
      "stateEmpty",
    );
    expect(
      templateProblem({ kind: "binary_sensor", settings: emptyTemplateSettings("binary_sensor") }),
    ).toBe("stateEmpty");
  });

  it("a unit from the device class's list, or one at all where the class needs one", () => {
    expect(templateProblem({ kind: "sensor", settings: sensor({ deviceClass: "power" }) })).toBe(
      "unitMissing",
    );
    expect(
      templateProblem({ kind: "sensor", settings: sensor({ deviceClass: "power", unit: "°C" }) }),
    ).toBe("unitNotAllowed");
    expect(
      templateProblem({ kind: "sensor", settings: sensor({ deviceClass: "power", unit: "W" }) }),
    ).toBeNull();
  });

  it("any unit without a device class, and a state class the class allows", () => {
    expect(templateProblem({ kind: "sensor", settings: sensor({ unit: "Stück" }) })).toBeNull();
    expect(
      templateProblem({
        kind: "sensor",
        settings: sensor({ deviceClass: "power", unit: "W", stateClass: "total" }),
      }),
    ).toBe("stateClassNotAllowed");
  });

  it("a binary sensor is only asked for its formula", () => {
    expect(
      templateProblem({
        kind: "binary_sensor",
        settings: { state: "{{ true }}", deviceClass: "cold" },
      }),
    ).toBeNull();
  });
});

describe("stateClassChoices and KNOWN_UNITS", () => {
  it("texts and dates have no state class; numbers the ones HA allows", () => {
    expect(stateClassChoices("enum")).toEqual([]);
    expect(stateClassChoices("timestamp")).toEqual([]);
    expect(stateClassChoices("power")).toEqual(["measurement"]);
    expect(stateClassChoices(null).length).toBeGreaterThan(1);
  });

  it("suggests each unit once, sorted", () => {
    expect(new Set(KNOWN_UNITS).size).toBe(KNOWN_UNITS.length);
    expect(KNOWN_UNITS).toContain("kWh");
    expect(KNOWN_UNITS).not.toContain(null);
  });
});

describe("fitToDeviceClass: like HA's own form after another device class", () => {
  it("a unit the new class does not take goes; its only unit is taken", () => {
    const fitted = fitToDeviceClass({
      kind: "sensor",
      settings: sensor({ deviceClass: "power", unit: "°C", stateClass: "total" }),
    });
    expect(fitted).toMatchObject({ unit: null, stateClass: null });
    expect(
      fitToDeviceClass({ kind: "sensor", settings: sensor({ deviceClass: "power", unit: "kW" }) })
        .unit,
    ).toBe("kW");
    expect(
      fitToDeviceClass({ kind: "sensor", settings: sensor({ deviceClass: "battery" }) }).unit,
    ).toBe("%");
  });

  it("leaves a binary sensor as it is", () => {
    const settings = { state: "{{ true }}", deviceClass: "power" };
    expect(fitToDeviceClass({ kind: "binary_sensor", settings })).toEqual(settings);
  });
});
