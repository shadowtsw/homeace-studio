import type { HaDevice, HaEntityRegistryEntry, HaState } from "../ha/ha.types";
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

  it("lists devices by name with the parent's name in front", () => {
    expect(toDeviceOptions(sources()).map((item) => [item.name, item.areaName])).toEqual([
      ["Power strip", "Hall"],
      ["Power strip Outlet", "Hall"],
    ]);
  });
});
