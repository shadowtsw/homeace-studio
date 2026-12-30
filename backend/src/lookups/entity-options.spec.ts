import type { HaEntityRegistryEntry, HaState } from "../ha/ha.types";
import { nameWithinDevice, toEntityOptions } from "./entity-options";

function registry(entityId: string, extra: Partial<HaEntityRegistryEntry>): HaEntityRegistryEntry {
  return {
    entity_id: entityId,
    unique_id: entityId,
    name: null,
    original_name: null,
    icon: null,
    platform: "demo",
    config_entry_id: null,
    categories: {},
    labels: [],
    area_id: null,
    disabled_by: null,
    hidden_by: null,
    ...extra,
  };
}

describe("entity options", () => {
  it("takes the name within the device, or the full name", () => {
    expect(
      nameWithinDevice({
        name: "Bewegungsmelder Flur Batterie",
        deviceName: "Bewegungsmelder Flur",
      }),
    ).toBe("Batterie");
    expect(nameWithinDevice({ name: "Flurlicht", deviceName: "Bewegungsmelder Flur" })).toBe(
      "Flurlicht",
    );
    expect(
      nameWithinDevice({ name: "Bewegungsmelder Flur", deviceName: "Bewegungsmelder Flur" }),
    ).toBe("Bewegungsmelder Flur");
    expect(nameWithinDevice({ name: "Gästemodus", deviceName: null })).toBe("Gästemodus");
  });

  it("adds device, area (own or the device's), labels and unit", () => {
    const options = toEntityOptions({
      states: [
        {
          entity_id: "sensor.flur_batterie",
          state: "78",
          attributes: { friendly_name: "Melder Flur Batterie", unit_of_measurement: "%" },
        },
        { entity_id: "light.bad", state: "off", attributes: { friendly_name: "Bad" } },
        { entity_id: "input_boolean.gast", state: "on", attributes: {} },
      ],
      registry: [
        registry("sensor.flur_batterie", { device_id: "d1", labels: ["batt"] }),
        registry("light.bad", { device_id: "d2", area_id: "bad" }),
      ],
      devices: [
        { id: "d1", name: "Melder Flur", name_by_user: null, area_id: "flur" },
        { id: "d2", name: "Spot", name_by_user: "Badlicht", area_id: "flur" },
      ],
      areas: [
        { area_id: "flur", name: "Flur", icon: null },
        { area_id: "bad", name: "Bad", icon: null },
      ],
      labels: [{ label_id: "batt", name: "Batterien", icon: null, color: null }],
      entityCategories: [],
    });

    expect(options.map((option) => option.entityId)).toEqual([
      "light.bad",
      "input_boolean.gast",
      "sensor.flur_batterie",
    ]);
    expect(options[2]).toMatchObject({
      shortName: "Batterie",
      deviceName: "Melder Flur",
      areaName: "Flur",
      labels: ["Batterien"],
      unit: "%",
    });
    expect(options[0]).toMatchObject({ deviceName: "Badlicht", areaId: "bad", areaName: "Bad" });
    expect(options[1]).toMatchObject({
      name: "input_boolean.gast",
      deviceId: null,
      areaName: null,
    });
  });

  it("gives the registry ID that device blocks use in place of the entity ID", () => {
    const options = toEntityOptions({
      states: [
        { entity_id: "light.lamp", state: "on", attributes: {} },
        { entity_id: "light.loose", state: "on", attributes: {} },
      ],
      registry: [registry("light.lamp", { id: "0123456789abcdef0123456789abcdef" })],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [],
    });

    expect(options.find((option) => option.entityId === "light.lamp")?.registryId).toBe(
      "0123456789abcdef0123456789abcdef",
    );
    expect(options.find((option) => option.entityId === "light.loose")).not.toHaveProperty(
      "registryId",
    );
  });

  it("names a registered one without attributes (HA is starting) like HA does: device and own name", () => {
    const options = toEntityOptions({
      states: [
        { entity_id: "sensor.door_battery", state: "unavailable", attributes: {} },
        { entity_id: "light.loose", state: "unavailable", attributes: {} },
      ],
      registry: [registry("sensor.door_battery", { device_id: "d1", original_name: "Battery" })],
      devices: [{ id: "d1", name: "Front door", name_by_user: null, area_id: null }],
      areas: [],
      labels: [],
      entityCategories: [],
    });

    expect(options.map(({ name, shortName }) => [name, shortName])).toEqual([
      ["Front door Battery", "Battery"],
      ["light.loose", "light.loose"],
    ]);
  });

  it("adds the disabled entities without a state only when asked, marked as disabled", () => {
    const sources = {
      states: [{ entity_id: "light.on", state: "on", attributes: { friendly_name: "On" } }],
      registry: [
        registry("light.on", { hidden_by: "integration", labels: ["batt"] }),
        registry("light.off", { disabled_by: "user", original_name: "Old lamp" }),
      ],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [],
    };

    expect(toEntityOptions(sources).map((option) => option.entityId)).toEqual(["light.on"]);

    const options = toEntityOptions({ ...sources, withDisabled: true });
    expect(options.map((option) => [option.entityId, option.isDisabled])).toEqual([
      ["light.off", true],
      ["light.on", false],
    ]);
    expect(options[0]).toMatchObject({ name: "Old lamp", state: "" });
    expect(options[1]).toMatchObject({ isHidden: true, labelIds: ["batt"] });
  });

  it("marks a password helper instead of telling its value; a disabled one just has none", () => {
    const [disabled, secret] = toEntityOptions({
      states: [
        {
          entity_id: "input_text.pin",
          state: "Geheim-7351",
          attributes: { mode: "password" } as HaState["attributes"],
        },
      ],
      registry: [
        registry("input_text.pin", {}),
        registry("input_text.old", { disabled_by: "user" }),
      ],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [],
      withDisabled: true,
    });

    expect(secret).toMatchObject({ entityId: "input_text.pin", state: "", isStateHidden: true });
    expect(disabled).toMatchObject({ entityId: "input_text.old", state: "" });
    expect(disabled).not.toHaveProperty("isStateHidden");
  });

  it("says where HA's words for its states are, unless only its domain has some", () => {
    const options = toEntityOptions({
      states: [
        {
          entity_id: "binary_sensor.tuer",
          state: "off",
          attributes: { friendly_name: "A", device_class: "door" },
        },
        { entity_id: "select.modus", state: "eco", attributes: { friendly_name: "B" } },
        { entity_id: "light.flur", state: "off", attributes: { friendly_name: "C" } },
      ],
      registry: [
        registry("binary_sensor.tuer", { platform: "hue", translation_key: "contact" }),
        registry("select.modus", { platform: "heizung", translation_key: "mode" }),
        registry("light.flur", { platform: "hue", translation_key: null }),
      ],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [],
    });

    expect(options.map((option) => option.statePlaces)).toEqual([
      ["hue.binary_sensor.contact", "binary_sensor.door"],
      ["heizung.select.mode"],
      undefined,
    ]);
    expect("statePlaces" in (options[2] ?? {})).toBe(false);
  });

  it("takes the modes of a climate device and a water heater as their possible states", () => {
    const options = toEntityOptions({
      states: [
        {
          entity_id: "climate.bad",
          state: "heat",
          attributes: { friendly_name: "A", hvac_modes: ["off", "heat"] },
        },
        {
          entity_id: "water_heater.keller",
          state: "eco",
          attributes: { friendly_name: "B", operation_list: ["eco", "gas"] },
        },
        {
          entity_id: "select.modus",
          state: "a",
          attributes: { friendly_name: "C", options: ["a", "b"] },
        },
        { entity_id: "light.flur", state: "off", attributes: { friendly_name: "D" } },
      ] as unknown as HaState[],
      registry: [],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [],
    });

    expect(options.map((option) => option.options)).toEqual([
      ["off", "heat"],
      ["eco", "gas"],
      ["a", "b"],
      null,
    ]);
  });

  it("says what the attributes of an entity can be, where it lists that", () => {
    const options = toEntityOptions({
      states: [
        {
          entity_id: "climate.bad",
          state: "heat",
          attributes: {
            friendly_name: "A",
            hvac_modes: ["off", "heat"],
            fan_modes: ["auto", "high"],
            preset_modes: "none",
          },
        },
        {
          entity_id: "light.flur",
          state: "on",
          attributes: { friendly_name: "B", effect_list: ["Regenbogen"], fan_modes: ["x"] },
        },
        { entity_id: "light.bad", state: "on", attributes: { friendly_name: "C" } },
      ] as unknown as HaState[],
      registry: [],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [],
    });

    expect(options.map((option) => option.attributeValues)).toEqual([
      { fan_mode: ["auto", "high"] },
      { effect: ["Regenbogen"] },
      undefined,
    ]);
    expect("attributeValues" in (options[2] ?? {})).toBe(false);
  });

  it("lists an event entity's kinds in HA's order, short ones and not endless (finding 13)", () => {
    const many = Array.from({ length: 600 }, (_, index) => `kind_${index}`);
    const options = toEntityOptions({
      states: [
        {
          entity_id: "event.a_action",
          state: "unknown",
          attributes: {
            friendly_name: "A",
            event_types: ["2_short_release", "x".repeat(256), "1_short_release"],
          },
        },
        {
          entity_id: "event.b_action",
          state: "unknown",
          attributes: { friendly_name: "B", event_types: many },
        },
      ] as unknown as HaState[],
      registry: [],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [],
    });

    expect(options[0]?.attributeValues).toEqual({
      event_type: ["2_short_release", "1_short_release"],
    });
    expect(options[1]?.attributeValues?.event_type).toEqual(many.slice(0, 500));
  });

  it("gives an event entity what its last event was, nothing before the first (finding 11)", () => {
    const options = toEntityOptions({
      states: [
        {
          entity_id: "event.a_action",
          state: "2026-12-13T23:47:05.000Z",
          attributes: { friendly_name: "A", event_type: "2_short_release", device_class: "button" },
        },
        {
          entity_id: "event.b_bell",
          state: "unknown",
          attributes: { friendly_name: "B", event_type: null },
        },
        { entity_id: "sensor.c", state: "1", attributes: { friendly_name: "C", event_type: "x" } },
      ],
      registry: [],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [],
    });

    expect(options.map((option) => option.eventType)).toEqual([
      "2_short_release",
      undefined,
      undefined,
    ]);
    expect("eventType" in (options[1] ?? {})).toBe(false);
  });

  it("cuts a very long event kind to 100 characters", () => {
    const [option] = toEntityOptions({
      states: [
        {
          entity_id: "event.long",
          state: "2026-12-14T08:00:00.000Z",
          attributes: { friendly_name: "Long", event_type: "x".repeat(5000) },
        },
      ],
      registry: [],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [],
    });

    expect(option?.eventType).toHaveLength(100);
  });

  it("gives an event entity what its last event brought besides its kind (Fund 18)", () => {
    // Event attributes HA's type does not list, as a real event entity sends them.
    const dimmer = {
      friendly_name: "Dimmer",
      device_class: "button",
      event_types: ["press"],
      event_type: "press",
      button: "up",
      level: 4,
    };
    const door = {
      friendly_name: "Zebra door",
      event_type: "ding",
      access_token: "abc",
      snapshot: "/api/x?token=abc",
    };
    const sensor = { friendly_name: "C", button: "x" };
    const options = toEntityOptions({
      states: [
        {
          entity_id: "event.dimmer_action",
          state: "2026-12-14T08:00:00.000Z",
          attributes: dimmer,
        },
        {
          entity_id: "event.somrig_action",
          state: "2026-12-14T08:00:00.000Z",
          attributes: { friendly_name: "Somrig", event_type: "1_short_release" },
        },
        {
          entity_id: "event.door",
          state: "2026-12-14T08:00:00.000Z",
          attributes: door,
        },
        { entity_id: "sensor.c", state: "1", attributes: sensor },
      ],
      registry: [],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [],
    });

    expect(options.map((option) => option.eventValues)).toEqual([
      undefined,
      { button: "up" },
      undefined,
      undefined,
    ]);
    expect("eventValues" in (options[2] ?? {})).toBe(false);
  });

  it("takes area and name of a child device from its parent", () => {
    const [option] = toEntityOptions({
      states: [{ entity_id: "switch.top", state: "on", attributes: { friendly_name: "Top" } }],
      registry: [registry("switch.top", { device_id: "top" })],
      devices: [
        { id: "plug", name: "Eve Energy", name_by_user: null, area_id: "wohnen" },
        { id: "top", name: "Top", name_by_user: null, area_id: null, parent_device_id: "plug" },
      ],
      areas: [{ area_id: "wohnen", name: "Wohnzimmer", icon: null }],
      labels: [],
      entityCategories: [],
    });

    expect(option).toMatchObject({
      shortName: "Top",
      deviceId: "top",
      deviceName: "Eve Energy Top",
      areaId: "wohnen",
      areaName: "Wohnzimmer",
    });
  });

  it("names the folder from HomeAce Studio's own scope and tells which entities can have one", () => {
    const options = toEntityOptions({
      states: [
        { entity_id: "light.terrasse", state: "off", attributes: { friendly_name: "Terrasse" } },
        { entity_id: "light.yaml", state: "off", attributes: { friendly_name: "YAML-Licht" } },
      ],
      registry: [
        // A category in another scope must not count as its folder.
        registry("light.terrasse", { categories: { homeace_entities: "c1", automation: "c9" } }),
      ],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [{ category_id: "c1", name: "Haus/Terrasse", icon: null }],
    });

    expect(options.find((option) => option.entityId === "light.terrasse")).toMatchObject({
      categoryPath: "Haus/Terrasse",
      isInRegistry: true,
    });
    expect(options.find((option) => option.entityId === "light.yaml")).toMatchObject({
      categoryPath: null,
      isInRegistry: false,
    });
  });
  it("gives a group the device classes of its members, for blueprint filters (0.17.3)", () => {
    const options = toEntityOptions({
      states: [
        {
          entity_id: "binary_sensor.hall",
          state: "off",
          attributes: { device_class: "motion" },
        },
        { entity_id: "binary_sensor.plain", state: "off", attributes: {} },
        {
          entity_id: "binary_sensor.motion_group",
          state: "off",
          attributes: { entity_id: ["binary_sensor.hall", "binary_sensor.deleted"] },
        },
        {
          entity_id: "binary_sensor.with_plain",
          state: "off",
          attributes: { entity_id: ["binary_sensor.plain"] },
        },
        { entity_id: "binary_sensor.silent_group", state: "unavailable", attributes: {} },
      ],
      registry: [
        registry("binary_sensor.motion_group", { platform: "group" }),
        registry("binary_sensor.with_plain", { platform: "group" }),
        registry("binary_sensor.silent_group", { platform: "group" }),
      ],
      devices: [],
      areas: [],
      labels: [],
      entityCategories: [],
    });
    const optionOf = (entityId: string) => options.find((item) => item.entityId === entityId);

    expect(optionOf("binary_sensor.motion_group")?.memberClasses).toEqual(["motion"]);
    expect(optionOf("binary_sensor.with_plain")?.memberClasses).toEqual([null]);
    expect(optionOf("binary_sensor.silent_group")?.memberClasses).toBeNull();
    // No group: the key is left out
    expect(optionOf("binary_sensor.hall")).not.toHaveProperty("memberClasses");
    expect(optionOf("binary_sensor.plain")).not.toHaveProperty("memberClasses");
  });
});
