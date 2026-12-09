import { templateWordsOf } from "./template-words";

describe("templateWordsOf", () => {
  it("picks fields, kinds, device classes and state classes; a sensor's words win", () => {
    const words = templateWordsOf({
      "component.template.config.step.binary_sensor.data.state": "Zustand (binär)",
      "component.template.config.step.sensor.data.state": "Zustand",
      "component.template.config.step.binary_sensor.sections.additional_options.data.delay_on":
        "Verzögerung ein",
      "component.template.config.step.user.menu_options.switch": "Schalter",
      "component.sensor.entity_component.power.name": "Leistung",
      "component.sensor.entity_component._.name": "Sensor",
      "component.binary_sensor.entity_component.cold.name": "Kälte",
      "component.sensor.entity_component._.state_attributes.state_class.state.total": "Summenwert",
      "component.light.entity_component.power.name": "nicht hier",
    });

    expect(words).toEqual({
      fields: { state: "Zustand", delay_on: "Verzögerung ein" },
      kinds: { switch: "Schalter" },
      deviceClasses: { sensor: { power: "Leistung" }, binary_sensor: { cold: "Kälte" } },
      stateClasses: { total: "Summenwert" },
    });
  });
});
