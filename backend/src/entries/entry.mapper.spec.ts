import type { HaCategory, HaEntityRegistryEntry, HaState } from "../ha/ha.types";
import type { CategoryScope } from "../categories/categories.constants";
import { mapToEntries, type HaSnapshot } from "./entry.mapper";

function registryEntry(overrides: Partial<HaEntityRegistryEntry>): HaEntityRegistryEntry {
  return {
    entity_id: "automation.example",
    unique_id: "example",
    name: null,
    original_name: null,
    icon: null,
    platform: "automation",
    config_entry_id: null,
    categories: {},
    labels: [],
    area_id: null,
    disabled_by: null,
    hidden_by: null,
    ...overrides,
  };
}

function state(entityId: string, value: string, friendlyName?: string): HaState {
  return { entity_id: entityId, state: value, attributes: { friendly_name: friendlyName } };
}

const NO_CATEGORIES: Record<CategoryScope, HaCategory[]> = {
  automation: [],
  script: [],
  scene: [],
  helpers: [],
  homeace_entities: [],
};

function snapshot(overrides: Partial<HaSnapshot>): HaSnapshot {
  return {
    registryEntries: [],
    states: [],
    helperConfigEntryIds: new Set(),
    categoriesByScope: NO_CATEGORIES,
    labels: [],
    areas: [],
    ...overrides,
  };
}

describe("mapToEntries", () => {
  it("hides the value of a password helper and says when it changed last", () => {
    const at = "2026-12-29T10:00:00Z";
    const helper = (entityId: string, mode: string): HaState => ({
      entity_id: entityId,
      state: "1234",
      attributes: { mode } as HaState["attributes"],
      last_changed: at,
    });
    const states = [helper("input_text.pin", "password"), helper("input_text.note", "text")];
    // One with a registry entry, one from YAML without
    const registryEntries = [
      registryEntry({ entity_id: "input_text.pin", platform: "input_text" }),
    ];
    const byId = new Map(
      mapToEntries(snapshot({ registryEntries, states })).map((entry) => [entry.entityId, entry]),
    );

    expect(byId.get("input_text.pin")).toMatchObject({
      state: "",
      isStateHidden: true,
      stateChangedAt: at,
    });
    expect(byId.get("input_text.note")).toMatchObject({ state: "1234" });
    expect(byId.get("input_text.note")).not.toHaveProperty("isStateHidden");
    expect(byId.get("input_text.note")).not.toHaveProperty("stateChangedAt");
    const yamlOnly = mapToEntries(snapshot({ states: [helper("input_text.pin", "password")] }));
    expect(JSON.stringify(yamlOnly)).not.toContain("1234");
  });

  it("resolves the category path from the scope of the entry kind", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [
          registryEntry({
            entity_id: "automation.terrasse_licht",
            categories: { automation: "cat-auto", helpers: "cat-helper" },
          }),
        ],
        categoriesByScope: {
          ...NO_CATEGORIES,
          automation: [{ category_id: "cat-auto", name: "Haus/Terrasse", icon: null }],
          helpers: [{ category_id: "cat-helper", name: "Falsch", icon: null }],
        },
      }),
    );

    expect(entries[0]).toMatchObject({
      kind: "automation",
      categoryId: "cat-auto",
      categoryPath: "Haus/Terrasse",
    });
  });

  it("carries HA's own ID, none for what is only a state (Fund 132)", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [registryEntry({ id: "0a1b", entity_id: "automation.licht" })],
        states: [state("script.alt", "off", "Alt")],
      }),
    );

    expect(entries.map((entry) => entry.registryId)).toEqual(["0a1b", undefined]);
  });

  it("knows HA's own page of an entry, also without a registry entry", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [
          registryEntry({ entity_id: "automation.terrasse_licht", unique_id: "17" }),
          registryEntry({ entity_id: "input_number.helligkeit", platform: "input_number" }),
        ],
        states: [state("script.alt", "off", "Alt")],
      }),
    );

    expect(entries.map((entry) => entry.haPage)).toEqual([
      "/config/automation/edit/17",
      null,
      "/config/script/show/script.alt",
    ]);
  });

  it("says where HA's words for its states are, also without a registry entry", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [
          registryEntry({
            entity_id: "binary_sensor.jemand_da",
            platform: "template",
            config_entry_id: "template-entry",
          }),
          registryEntry({ entity_id: "timer.licht", platform: "timer" }),
        ],
        states: [
          {
            entity_id: "binary_sensor.jemand_da",
            state: "on",
            attributes: { device_class: "occupancy" },
          },
          state("timer.licht", "idle"),
          { entity_id: "timer.yaml", state: "idle", attributes: { device_class: "window" } },
        ],
        helperConfigEntryIds: new Set(["template-entry"]),
      }),
    );

    expect(entries.map((entry) => [entry.entityId, entry.statePlaces])).toEqual([
      ["binary_sensor.jemand_da", ["binary_sensor.occupancy"]],
      ["timer.licht", undefined],
      ["timer.yaml", ["timer.window"]],
    ]);
  });

  it("detects helpers by domain and by helper config entry, and skips other entities", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [
          registryEntry({ entity_id: "input_number.helligkeit" }),
          registryEntry({ entity_id: "sensor.pv_ueberschuss", config_entry_id: "template-entry" }),
          registryEntry({ entity_id: "sensor.temperatur", config_entry_id: "zigbee-entry" }),
          registryEntry({ entity_id: "light.terrasse" }),
        ],
        helperConfigEntryIds: new Set(["template-entry"]),
      }),
    );

    const helperIds = entries.map((entry) => entry.entityId);
    expect(helperIds).toEqual(["input_number.helligkeit", "sensor.pv_ueberschuss"]);
    expect(entries.every((entry) => entry.kind === "helper")).toBe(true);
  });

  it("marks group helpers, and nothing else", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [
          registryEntry({
            entity_id: "light.erdgeschoss",
            platform: "group",
            config_entry_id: "group-entry",
          }),
          registryEntry({ entity_id: "sensor.pv", platform: "template", config_entry_id: "tpl" }),
          registryEntry({ entity_id: "light.fremd", platform: "group", config_entry_id: "tpl" }),
          registryEntry({ entity_id: "input_boolean.gast", platform: "input_boolean" }),
        ],
        helperConfigEntryIds: new Set(["group-entry", "tpl"]),
        groupConfigEntryIds: new Set(["group-entry"]),
      }),
    );

    expect(entries.map((entry) => [entry.entityId, entry.isGroupHelper])).toEqual([
      ["light.erdgeschoss", true],
      ["sensor.pv", undefined],
      ["light.fremd", undefined],
      ["input_boolean.gast", undefined],
    ]);
    expect("isGroupHelper" in (entries[1] ?? {})).toBe(false);
  });

  it("marks 'Schalter als …' helpers with their switch, never with other registry options", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [
          registryEntry({
            entity_id: "light.stehlampe",
            platform: "switch_as_x",
            config_entry_id: "sx-entry",
            unique_id: "sx-entry",
            options: {
              switch_as_x: { entity_id: "switch.steckdose", invert: false },
              conversation: { should_expose: true },
            },
          }),
          registryEntry({
            entity_id: "light.fremd",
            platform: "switch_as_x",
            config_entry_id: "tpl",
            unique_id: "tpl",
            options: { switch_as_x: { entity_id: "switch.x", invert: false } },
          }),
        ],
        helperConfigEntryIds: new Set(["sx-entry", "tpl"]),
        switchAsConfigEntryIds: new Set(["sx-entry"]),
      }),
    );

    expect(entries.map((entry) => [entry.entityId, entry.switchAs])).toEqual([
      ["light.stehlampe", { switchId: "switch.steckdose", invert: false }],
      ["light.fremd", undefined],
    ]);
    expect(JSON.stringify(entries)).not.toContain("should_expose");
  });

  it("marks template helpers and leads them to HA's list of helpers", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [
          registryEntry({
            entity_id: "sensor.pv",
            platform: "template",
            config_entry_id: "tpl",
            unique_id: "tpl",
          }),
          registryEntry({
            entity_id: "sensor.fremd",
            platform: "template",
            config_entry_id: "grp",
            unique_id: "grp",
          }),
          // R2-F4: a second entity of the same entry is not the helper the backend edits
          registryEntry({
            entity_id: "sensor.pv_extra",
            platform: "template",
            config_entry_id: "tpl",
            unique_id: "other",
          }),
          registryEntry({ entity_id: "light.gruppe", platform: "group", config_entry_id: "tpl" }),
        ],
        helperConfigEntryIds: new Set(["tpl", "grp"]),
        groupConfigEntryIds: new Set(["grp"]),
        templateConfigEntryIds: new Set(["tpl"]),
      }),
    );

    expect(entries.map((entry) => [entry.entityId, entry.isTemplateHelper, entry.haPage])).toEqual([
      ["sensor.pv", true, "/config/helpers"],
      ["sensor.fremd", undefined, null],
      ["sensor.pv_extra", undefined, null],
      ["light.gruppe", undefined, null],
    ]);
  });

  it("marks scenes of integrations, not scenes from scenes.yaml or packages (0.16.3)", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [
          registryEntry({ entity_id: "scene.abend", platform: "homeassistant", unique_id: "17" }),
          registryEntry({ entity_id: "scene.hue_relax", platform: "hue", unique_id: "hue-1" }),
          registryEntry({ entity_id: "automation.hue_licht", platform: "automation" }),
        ],
      }),
    );

    expect(entries.map((entry) => [entry.entityId, entry.isIntegrationScene])).toEqual([
      ["scene.abend", undefined],
      ["scene.hue_relax", true],
      ["automation.hue_licht", undefined],
    ]);
    expect("isIntegrationScene" in (entries[0] ?? {})).toBe(false);
  });

  it("prefers the user's name, then the friendly name, then the integration name", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [
          registryEntry({ entity_id: "script.a", name: "User name", original_name: "Original" }),
          registryEntry({ entity_id: "script.b", original_name: "Original" }),
          registryEntry({ entity_id: "script.c", original_name: "Original" }),
        ],
        states: [state("script.a", "off", "Friendly"), state("script.b", "off", "Friendly")],
      }),
    );

    expect(entries.map((entry) => entry.name)).toEqual(["User name", "Friendly", "Original"]);
  });

  it("marks disabled entities and has no state for them", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [registryEntry({ entity_id: "scene.kino", disabled_by: "user" })],
      }),
    );

    expect(entries[0]).toMatchObject({ isDisabled: true, state: null });
  });

  it("resolves label and area names and skips labels HA no longer knows", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [registryEntry({ labels: ["licht", "deleted"], area_id: "terrasse" })],
        labels: [{ label_id: "licht", name: "Licht", icon: null, color: "amber" }],
        areas: [{ area_id: "terrasse", name: "Terrasse", icon: null }],
      }),
    );

    expect(entries[0]?.labels).toEqual([{ labelId: "licht", name: "Licht", color: "amber" }]);
    expect(entries[0]?.area).toEqual({ areaId: "terrasse", name: "Terrasse" });
  });

  it("takes the user's icon first, then the icon from the state", () => {
    const entries = mapToEntries(
      snapshot({
        registryEntries: [
          registryEntry({ entity_id: "script.a", icon: "mdi:star" }),
          registryEntry({ entity_id: "script.b" }),
        ],
        states: [
          { entity_id: "script.a", state: "off", attributes: { icon: "mdi:sun" } },
          { entity_id: "script.b", state: "off", attributes: { icon: "mdi:sun" } },
        ],
      }),
    );

    expect(entries.map((entry) => entry.icon)).toEqual(["mdi:star", "mdi:sun"]);
  });

  it("adds entities that exist only as state, without registry data", () => {
    const entries = mapToEntries(
      snapshot({ states: [state("input_boolean.yaml_schalter", "on", "YAML Schalter")] }),
    );

    expect(entries).toEqual([
      expect.objectContaining({
        entityId: "input_boolean.yaml_schalter",
        name: "YAML Schalter",
        state: "on",
        categoryPath: null,
        isInRegistry: false,
      }),
    ]);
  });
});
