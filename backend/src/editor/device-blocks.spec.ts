import { collectDeviceRefs, deviceWordsByDomain, integrationDomainsIn } from "./device-blocks";

const BED_LIGHT = "8f4e2c4d7a1b4e0f9c3d2b1a0e9f8d7c";

describe("collectDeviceRefs", () => {
  it("finds the devices and entities of device triggers, conditions and actions anywhere", () => {
    const config = {
      triggers: [
        {
          trigger: "device",
          device_id: "dev1",
          domain: "light",
          entity_id: BED_LIGHT,
          type: "turned_on",
        },
        {
          triggers: [
            { platform: "device", device_id: "dev2", domain: "mqtt", type: "button_short_press" },
          ],
        },
      ],
      conditions: [
        {
          or: [
            {
              condition: "device",
              device_id: "dev1",
              domain: "light",
              entity_id: "light.bed_light",
              type: "is_on",
            },
          ],
        },
      ],
      actions: [
        {
          if: [],
          then: [{ device_id: "dev3", domain: "mobile_app", type: "notify", message: "Hi" }],
        },
        {
          wait_for_trigger: [
            {
              trigger: "device",
              device_id: "dev1",
              domain: "light",
              entity_id: BED_LIGHT,
              type: "turned_off",
            },
          ],
        },
      ],
    };

    expect(collectDeviceRefs(config)).toEqual({
      deviceIds: ["dev1", "dev2", "dev3"],
      entityRefs: [BED_LIGHT, "light.bed_light"],
    });
  });

  it("leaves out what only names a device: targets and the scanner of a tag", () => {
    const config = {
      triggers: [{ trigger: "tag", tag_id: "abc", device_id: "scanner" }],
      actions: [{ action: "light.turn_on", target: { device_id: ["dev1"] } }],
    };

    expect(collectDeviceRefs(config)).toEqual({ deviceIds: [], entityRefs: [] });
  });

  it("skips values that are no text, like a template list", () => {
    const config = { actions: [{ device_id: ["dev1"], domain: "light", entity_id: 3 }] };

    expect(collectDeviceRefs(config)).toEqual({ deviceIds: [], entityRefs: [] });
  });
});

describe("deviceWordsByDomain", () => {
  it("keeps HA's words of device blocks per integration, without the common prefix", () => {
    const resources = {
      "component.light.device_automation.action_type.turn_on": "{entity_name} einschalten",
      "component.light.device_automation.extra_fields.brightness_pct": "Helligkeit",
      "component.mobile_app.device_automation.action_type.notify": "Eine Benachrichtigung senden",
      "component.light.services.turn_on.name": "Einschalten",
      "component.lightning.device_automation.action_type.flash": "Blitzen",
    };

    expect(deviceWordsByDomain({ resources, domains: ["light", "mobile_app", "zha"] })).toEqual({
      light: {
        "action_type.turn_on": "{entity_name} einschalten",
        "extra_fields.brightness_pct": "Helligkeit",
      },
      mobile_app: { "action_type.notify": "Eine Benachrichtigung senden" },
      zha: {},
    });
  });
});

describe("integrationDomainsIn", () => {
  it("reads a comma-separated list of integrations, each once", () => {
    expect(integrationDomainsIn("light, mobile_app,light")).toEqual(["light", "mobile_app"]);
  });

  it("skips what is no integration name and stops at fifty", () => {
    const many = Array.from({ length: 60 }, (_, index) => `d${index}`).join(",");

    expect(integrationDomainsIn("light,../x,Light,a.b,,mqtt")).toEqual(["light", "mqtt"]);
    expect(integrationDomainsIn(many)).toHaveLength(50);
    expect(integrationDomainsIn(undefined)).toEqual([]);
    expect(integrationDomainsIn(["light", "mqtt"])).toEqual([]);
    expect(integrationDomainsIn("x".repeat(65))).toEqual([]);
  });
});
