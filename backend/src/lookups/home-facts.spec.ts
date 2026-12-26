import type { HaDevice, HaEntityRegistryEntry, HaState } from "../ha/ha.types";
import { toEntityOptions } from "./entity-options";
import { toDeviceOptions, toHomeFacts, type HomeSources } from "./home-facts";

const entry = (fields: Partial<HaEntityRegistryEntry>): HaEntityRegistryEntry =>
  ({
    unique_id: "u",
    name: null,
    original_name: null,
    icon: null,
    platform: "demo",
    config_entry_id: null,
    categories: {},
    labels: [],
    area_id: null,
    device_id: null,
    ...fields,
  }) as HaEntityRegistryEntry;

const device = (fields: Partial<HaDevice> & { id: string }): HaDevice => ({
  name: null,
  name_by_user: null,
  area_id: null,
  ...fields,
});

function sources(): HomeSources {
  const states: HaState[] = [
    {
      entity_id: "binary_sensor.hall_motion",
      state: "off",
      attributes: { device_class: "motion" },
    },
  ];
  return {
    states,
    registry: [
      entry({
        entity_id: "binary_sensor.hall_motion",
        platform: "mqtt",
        device_id: "outlet",
        config_entry_id: "entry-zha",
      }),
      entry({ entity_id: "sensor.hall_power", platform: "template", device_id: "outlet" }),
    ],
    devices: [
      device({ id: "strip", name: "Power strip", area_id: "hall" }),
      device({
        id: "outlet",
        name: "Outlet",
        parent_device_id: "strip",
        manufacturer: "Acme",
        model: "Strip 4",
        model_id: "ST-4",
      }),
    ],
    areas: [{ area_id: "hall", name: "Hall" } as HomeSources["areas"][number]],
    configEntries: [{ entry_id: "entry-zha", domain: "zha", title: "Zigbee" }],
  };
}

describe("home facts", () => {
  it("takes a device's integrations from its entities and their config entries", () => {
    const facts = toHomeFacts(sources());
    const outlet = facts.devices.find((item) => item.id === "outlet");

    expect(outlet).toMatchObject({
      modelId: "ST-4",
      integrations: ["mqtt", "template", "zha"],
      areaId: "hall",
    });
    expect(outlet?.entities.map((item) => item.entityId)).toEqual([
      "binary_sensor.hall_motion",
      "sensor.hall_power",
    ]);
  });

  it("counts entities with a registry entry only, and their area through the parent device", () => {
    const facts = toHomeFacts(sources());

    expect(facts.entities.find((item) => item.entityId === "sensor.hall_power")).toEqual({
      entityId: "sensor.hall_power",
      deviceClass: null,
      integration: "template",
      deviceId: "outlet",
      areaId: "hall",
    });
    expect(facts.areaIds).toEqual(["hall"]);
  });

  describe("a group carries the classes of its members (0.17.3)", () => {
    const withGroups = (): HomeSources => {
      const base = sources();
      return {
        ...base,
        states: [
          ...base.states,
          {
            entity_id: "binary_sensor.presence",
            state: "on",
            attributes: { device_class: "occupancy" },
          },
          {
            entity_id: "binary_sensor.motion_group",
            state: "off",
            attributes: { entity_id: ["binary_sensor.hall_motion"] },
          },
          {
            entity_id: "binary_sensor.mixed_group",
            state: "on",
            attributes: {
              entity_id: ["binary_sensor.presence", "binary_sensor.motion_group"],
            },
          },
          { entity_id: "binary_sensor.silent_group", state: "unavailable", attributes: {} },
        ],
        registry: [
          ...base.registry,
          entry({ entity_id: "binary_sensor.motion_group", platform: "group" }),
          entry({ entity_id: "binary_sensor.mixed_group", platform: "group" }),
          entry({ entity_id: "binary_sensor.silent_group", platform: "group" }),
          // Disabled: no state
          entry({
            entity_id: "binary_sensor.disabled_group",
            platform: "group",
            disabled_by: "user",
          }),
        ],
      };
    };
    const sorted = (classes: readonly (string | null)[] | null | undefined) =>
      classes ? [...classes].sort() : classes;

    it("a group has memberClasses, null without members shown; a plain entity has no key", () => {
      const facts = toHomeFacts(withGroups());
      const factOf = (entityId: string) =>
        facts.entities.find((item) => item.entityId === entityId);

      expect(factOf("binary_sensor.motion_group")).toEqual({
        entityId: "binary_sensor.motion_group",
        deviceClass: null,
        integration: "group",
        deviceId: null,
        areaId: null,
        memberClasses: ["motion"],
      });
      expect(sorted(factOf("binary_sensor.mixed_group")?.memberClasses)).toEqual([
        "motion",
        "occupancy",
      ]);
      expect(factOf("binary_sensor.silent_group")?.memberClasses).toBeNull();
      expect(factOf("binary_sensor.disabled_group")?.memberClasses).toBeNull();
      expect(factOf("binary_sensor.hall_motion")).not.toHaveProperty("memberClasses");
      expect(factOf("sensor.hall_power")).not.toHaveProperty("memberClasses");
    });

    it("the entity list of the fill list gives the same answer for the same sources", () => {
      const all = withGroups();
      const facts = toHomeFacts(all);
      const options = toEntityOptions({
        states: all.states,
        registry: all.registry,
        devices: all.devices,
        areas: all.areas,
        labels: [],
        entityCategories: [],
        withDisabled: true,
      });

      expect(options.length).toBeGreaterThan(0);
      for (const option of options) {
        const fact = facts.entities.find((item) => item.entityId === option.entityId);

        expect("memberClasses" in option).toBe("memberClasses" in (fact ?? {}));
        expect(option.memberClasses).toEqual(fact?.memberClasses);
        expect(option.deviceClass).toBe(fact?.deviceClass);
      }
      expect(
        options.find((item) => item.entityId === "binary_sensor.disabled_group")?.memberClasses,
      ).toBeNull();
    });
  });

  it("lists devices by name with the parent's name in front", () => {
    expect(toDeviceOptions(sources()).map((item) => [item.name, item.areaName])).toEqual([
      ["Power strip", "Hall"],
      ["Power strip Outlet", "Hall"],
    ]);
  });
});
