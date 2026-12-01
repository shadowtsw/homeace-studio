import { buildCatalog, type CatalogSources } from "./catalog.mapper";

const sources: CatalogSources = {
  triggers: {
    "zone.entered": {
      fields: {
        for: { required: true, default: "00:00:00", selector: { duration: {} } },
        zone: { required: true, selector: { entity: { domain: ["zone"] } } },
      },
      target: { entity: [{ domain: ["person"] }] },
    },
    "sun.dusk": {
      fields: {
        type: {
          required: true,
          default: "civil",
          selector: {
            select: { options: ["civil", "nautical", "new"], translation_key: "twilight_type" },
          },
        },
        // Some options come with their words already
        order: { selector: { select: { options: [{ value: "a", label: "A" }, "b"] } } },
      },
      target: null,
    },
  },
  conditions: { "switch.is_on": { fields: {}, target: { entity: [{ domain: ["switch"] }] } } },
  services: {
    climate: {
      set_temperature: {
        name: "Set target temperature",
        fields: {
          temperature: { selector: { number: { step: 0.1 } } },
          temperature_range: {
            fields: {
              target_temp_high: { selector: { number: {} } },
              target_temp_low: { selector: { number: {} } },
            },
          },
        },
        target: { entity: [{ domain: ["climate"] }] },
      },
    },
    // Each script is its own action; HA names it by the alias and has no translation for it.
    script: {
      abendstimmung: {
        name: "Abendstimmung",
        description: "",
        fields: { dauer: { name: "Dauer", description: "Wie lange", selector: { number: {} } } },
      },
    },
  },
  translations: {
    triggers: {
      "component.zone.triggers.entered.name": "Zone betreten",
      "component.zone.triggers.entered.fields.for.name": "Für mindestens",
    },
    conditions: {},
    services: {
      "component.climate.services.set_temperature.name": "Solltemperatur einstellen",
      "component.climate.services.set_temperature.fields.temperature.name": "Soll-Temperatur",
    },
    selectors: {
      "component.sun.selector.twilight_type.options.civil": "Bürgerliche Dämmerung",
      "component.sun.selector.twilight_type.options.nautical": "Nautische Dämmerung",
      "component.light.selector.twilight_type.options.new": "not this integration",
    },
    entities: {
      "component.sun.entity_component._.state_attributes.elevation.name": "Höhe",
      "component.sun.entity_component._.state.below_horizon": "Unter dem Horizont",
      "component.sun.entity.binary_sensor.solar_rising.state.on": "Zunehmend",
    },
  },
};

describe("buildCatalog", () => {
  const catalog = buildCatalog(sources);

  it("names triggers and their fields from the translations", () => {
    expect(catalog.triggers["zone.entered"]).toMatchObject({
      name: "Zone betreten",
      target: { entity: [{ domain: ["person"] }] },
      fields: {
        for: { name: "Für mindestens", required: true, default: "00:00:00" },
        zone: { name: null, required: true, selector: { entity: { domain: ["zone"] } } },
      },
    });
  });

  it("gives the options of a select field HA's words; those without stay as they are", () => {
    const fields = catalog.triggers["sun.dusk"]?.fields;

    expect(fields?.type?.selector).toEqual({
      select: {
        options: [
          { value: "civil", label: "Bürgerliche Dämmerung" },
          { value: "nautical", label: "Nautische Dämmerung" },
          "new",
        ],
        translation_key: "twilight_type",
      },
    });
    expect(fields?.order?.selector).toEqual({
      select: { options: [{ value: "a", label: "A" }, "b"] },
    });
  });

  it("has HA's words for states", () => {
    expect(catalog.states).toEqual({
      sun: { below_horizon: "Unter dem Horizont" },
      "sun.binary_sensor.solar_rising": { on: "Zunehmend" },
    });
  });

  it("has HA's names of attributes", () => {
    expect(catalog.attributes).toEqual({ sun: { elevation: "Höhe" } });
  });

  it("falls back to the key when HA has no translation", () => {
    expect(catalog.conditions["switch.is_on"]?.name).toBe("switch.is_on");
  });

  it("keys actions like configs use them and flattens field sections", () => {
    const action = catalog.actions["climate.set_temperature"];

    expect(action?.name).toBe("Solltemperatur einstellen");
    expect(Object.keys(action?.fields ?? {})).toEqual([
      "temperature",
      "target_temp_high",
      "target_temp_low",
    ]);
    expect(action?.fields.temperature?.name).toBe("Soll-Temperatur");
  });

  it("prefers the translation over HA's English name", () => {
    expect(catalog.actions["climate.set_temperature"]?.name).toBe("Solltemperatur einstellen");
  });

  it("names a script and its fields by HA's own texts when there is no translation", () => {
    expect(catalog.actions["script.abendstimmung"]).toMatchObject({
      name: "Abendstimmung",
      description: null,
      fields: { dauer: { name: "Dauer", description: "Wie lange" } },
    });
  });
});
