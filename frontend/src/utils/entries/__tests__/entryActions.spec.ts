import { describe, expect, it } from "vitest";

import type { Entry } from "@/types/entry";

import {
  canDelete,
  canDuplicate,
  canToggle,
  hasEditableSettings,
  supportsAction,
  toggleAction,
} from "../entryActions";

function entry(overrides: Partial<Entry>): Entry {
  return {
    entityId: "automation.licht",
    kind: "automation",
    domain: "automation",
    name: "Licht",
    icon: null,
    categoryId: null,
    categoryPath: null,
    labels: [],
    area: null,
    state: "on",
    isDisabled: false,
    isHidden: false,
    isInRegistry: true,
    haPage: null,
    isFavorite: false,
    note: null,
    ...overrides,
  };
}

describe("entry actions", () => {
  it("offers a switch for automations and toggles, and runs for scripts, scenes and buttons", () => {
    expect(canToggle(entry({}))).toBe(true);
    expect(canToggle(entry({ domain: "input_boolean" }))).toBe(true);
    expect(canToggle(entry({ domain: "scene" }))).toBe(false);
    expect(supportsAction({ entry: entry({ domain: "scene" }), action: "run" })).toBe(true);
    expect(supportsAction({ entry: entry({ domain: "input_button" }), action: "run" })).toBe(true);
    expect(supportsAction({ entry: entry({ domain: "input_number" }), action: "run" })).toBe(false);
  });

  it("offers nothing for disabled entities", () => {
    expect(canToggle(entry({ isDisabled: true }))).toBe(false);
    expect(supportsAction({ entry: entry({ isDisabled: true }), action: "run" })).toBe(false);
  });

  it("switches off what is on and on what is off", () => {
    expect(toggleAction(entry({ state: "on" }))).toBe("turnOff");
    expect(toggleAction(entry({ state: "off" }))).toBe("turnOn");
  });

  it("deletes storage helpers, automations, scripts and scenes that are in the registry", () => {
    expect(canDelete(entry({ domain: "input_boolean" }))).toBe(true);
    expect(canDelete(entry({ domain: "automation" }))).toBe(true);
    expect(canDelete(entry({ domain: "script" }))).toBe(true);
    expect(canDelete(entry({ domain: "sensor" }))).toBe(false);
    expect(canDelete(entry({ domain: "scene" }))).toBe(true);
    expect(canDelete(entry({ domain: "scene", isInRegistry: false }))).toBe(false);
    expect(canDelete(entry({ domain: "input_boolean", isInRegistry: false }))).toBe(false);
    expect(canDelete(entry({ domain: "automation", isInRegistry: false }))).toBe(false);
  });

  it("deletes 'Schalter als …' helpers (that shows the switch again), never copies them", () => {
    const switchAs = entry({
      kind: "helper",
      domain: "light",
      switchAs: { switchId: "switch.steckdose", invert: false },
    });

    expect(canDelete(switchAs)).toBe(true);
    expect(canDuplicate(switchAs)).toBe(false);
    expect(hasEditableSettings(switchAs)).toBe(false);
  });
});

describe("canDuplicate and hasEditableSettings", () => {
  it("copy automations, scripts, scenes and storage helpers, not other sensors", () => {
    expect(canDuplicate(entry({ domain: "automation" }))).toBe(true);
    expect(canDuplicate(entry({ domain: "counter" }))).toBe(true);
    // Like deleting: the backend refuses scenes outside scenes.yaml (0.16.3)
    expect(canDuplicate(entry({ domain: "scene" }))).toBe(true);
    expect(canDuplicate(entry({ domain: "scene", isInRegistry: false }))).toBe(false);
    expect(canDuplicate(entry({ domain: "sensor" }))).toBe(false);
    expect(canDuplicate(entry({ domain: "input_number", isInRegistry: false }))).toBe(false);
  });

  it("neither copy nor delete scenes of integrations: HA keeps them (0.16.3)", () => {
    const hue = entry({ domain: "scene", kind: "scene", isIntegrationScene: true });

    expect(canDuplicate(hue)).toBe(false);
    expect(canDelete(hue)).toBe(false);
  });

  it("copy and delete group helpers made in HA's UI, never YAML groups", () => {
    const group = entry({ domain: "light", kind: "helper", isGroupHelper: true });

    expect(canDuplicate(group)).toBe(true);
    expect(canDelete(group)).toBe(true);
    expect(canDuplicate(entry({ domain: "light", kind: "helper" }))).toBe(false);
    expect(canDelete(entry({ domain: "light", kind: "helper" }))).toBe(false);
    expect(hasEditableSettings(group)).toBe(false);
  });

  it("delete every template helper, copy the kinds HomeAce Studio changes (0.17 K4)", () => {
    const sensor = entry({ domain: "sensor", kind: "helper", isTemplateHelper: true });
    const binary = entry({ domain: "binary_sensor", kind: "helper", isTemplateHelper: true });
    const button = entry({ domain: "button", kind: "helper", isTemplateHelper: true });

    expect([sensor, binary, button].map(canDelete)).toEqual([true, true, true]);
    expect([sensor, binary, button].map(canDuplicate)).toEqual([true, true, false]);
    expect(hasEditableSettings(sensor)).toBe(false);
    expect(canDelete({ ...sensor, isInRegistry: false })).toBe(false);
  });

  it("edit the settings of storage helpers only", () => {
    expect(hasEditableSettings(entry({ domain: "timer" }))).toBe(true);
    expect(hasEditableSettings(entry({ domain: "sensor" }))).toBe(false);
  });
});
