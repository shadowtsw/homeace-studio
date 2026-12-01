import { buildCatalog } from "../editor/catalog.mapper";
import { HaEditorRepository } from "../editor/repositories/ha-editor.repository";
import { DemoHaConnectionService, DemoHaRestService } from "./demo-ha.services";
import { createDemoHome } from "./demo-home";
import { FakeHa } from "./fake-ha";

async function catalogIn(language: string) {
  const fake = new FakeHa(createDemoHome());
  const repository = new HaEditorRepository(
    new DemoHaConnectionService(fake),
    new DemoHaRestService(fake),
  );

  return buildCatalog(await repository.loadCatalogSources(language));
}

describe("the demo's kinds of triggers and conditions", () => {
  it("reach the editor with HA's words, as from a real HA", async () => {
    const catalog = await catalogIn("de");

    expect(catalog.triggers["light.turned_on"]).toMatchObject({
      name: "Leuchte eingeschaltet",
      fields: {
        behavior: { name: "Auslösen, sobald", required: true, default: "each" },
        for: { name: "Für mindestens", default: "00:00:00" },
      },
    });
    expect(catalog.conditions["light.is_on"]?.fields.behavior).toMatchObject({
      name: "Bedingung erfüllt, wenn",
      default: "any",
    });
    expect(catalog.triggers["sun.dusk"]?.fields.type?.selector).toMatchObject({
      select: { options: [{ value: "civil", label: "Bürgerlich" }, {}, {}] },
    });
    expect(catalog.triggers.mqtt).toMatchObject({
      name: "MQTT-Nachricht empfangen",
      fields: { topic: { name: "Topic", required: true } },
    });
  });

  it("come with HA's words for the states of the home, in every language of the UI", async () => {
    expect((await catalogIn("de")).states).toMatchObject({
      sun: { below_horizon: "Unter dem Horizont" },
      "binary_sensor.motion": { on: "Erkannt", off: "Frei" },
    });
    expect((await catalogIn("ru")).states.person?.home).toBe("Дома");
    expect((await catalogIn("xx")).states.person?.home).toBe("Home");
  });

  it("are in English where the demo has no other words", async () => {
    const catalog = await catalogIn("fr");

    expect(catalog.triggers["sun.sunset"]?.name).toBe("Sunset");
    expect(catalog.triggers["sun.sunset"]?.fields.offset?.name).toBe("Offset");
  });
});
