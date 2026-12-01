import { statePlacesOf, toAttributeNames, toStateWords } from "./state-words";

describe("toStateWords", () => {
  it("files HA's words for states under domain, device class and integration", () => {
    const words = toStateWords({
      "component.sun.entity_component._.state.below_horizon": "Unter dem Horizont",
      "component.sun.entity_component._.name": "Sonne",
      "component.binary_sensor.entity_component._.state.on": "Ein",
      "component.binary_sensor.entity_component.door.state.on": "Geöffnet",
      "component.binary_sensor.entity_component.door.state.off": "Geschlossen",
      "component.sun.entity.binary_sensor.solar_rising.state.on": "Zunehmend",
      "component.sun.entity.binary_sensor.solar_rising.name": "Solare Zunahme",
    });

    expect(words).toEqual({
      sun: { below_horizon: "Unter dem Horizont" },
      binary_sensor: { on: "Ein" },
      "binary_sensor.door": { on: "Geöffnet", off: "Geschlossen" },
      "sun.binary_sensor.solar_rising": { on: "Zunehmend" },
    });
  });

  it("keeps the values of attributes apart from the states", () => {
    const words = toStateWords({
      "component.climate.entity_component._.state.heat": "Heizbetrieb",
      "component.climate.entity_component._.state_attributes.hvac_action.state.heating": "Heizt",
      "component.climate.entity_component._.state_attributes.hvac_action.name": "Aktion",
      "component.demo.entity.fan.demo.state_attributes.preset_mode.state.sleep": "Schlafen",
    });

    expect(words).toEqual({
      climate: { heat: "Heizbetrieb" },
      "climate:hvac_action": { heating: "Heizt" },
      "demo.fan.demo:preset_mode": { sleep: "Schlafen" },
    });
  });

  it("takes whatever names an integration makes up, without touching anything else", () => {
    const words = toStateWords({
      "component.__proto__.entity_component._.state.polluted": "x",
      "component.sun.entity_component._.state.1.5": "eineinhalb",
    });

    expect(Object.keys(words)).toEqual(["__proto__", "sun"]);
    expect(words.sun?.["1.5"]).toBe("eineinhalb");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("toAttributeNames", () => {
  it("files HA's names of attributes where the words for states are", () => {
    const names = toAttributeNames({
      "component.climate.entity_component._.state_attributes.fan_mode.name": "Lüftermodus",
      "component.climate.entity_component._.state_attributes.fan_mode.state.high": "Hoch",
      "component.climate.entity_component._.name": "Thermostat",
      "component.event.entity_component.button.state_attributes.event_type.name": "Ereignis",
      "component.demo.entity.fan.demo.state_attributes.preset_mode.name": "Stufe",
      "component.demo.entity.fan.demo.name": "Ventilator",
    });

    expect(names).toEqual({
      climate: { fan_mode: "Lüftermodus" },
      "event.button": { event_type: "Ereignis" },
      "demo.fan.demo": { preset_mode: "Stufe" },
    });
  });
});

describe("statePlacesOf", () => {
  const door = { device_class: "door" };

  it("looks at the integration first, then at the device class, as HA does", () => {
    const registryEntry = { platform: "hue", translation_key: "contact" };

    expect(
      statePlacesOf({ entityId: "binary_sensor.tuer", attributes: door, registryEntry }),
    ).toEqual(["hue.binary_sensor.contact", "binary_sensor.door"]);
  });

  it("leaves out what an entity does not have", () => {
    const entityId = "binary_sensor.tuer";
    const plain = { platform: "hue", translation_key: null };

    expect(statePlacesOf({ entityId, attributes: door, registryEntry: null })).toEqual([
      "binary_sensor.door",
    ]);
    expect(statePlacesOf({ entityId, attributes: {}, registryEntry: plain })).toEqual([]);
    expect(statePlacesOf({ entityId, attributes: undefined, registryEntry: undefined })).toEqual(
      [],
    );
  });
});
