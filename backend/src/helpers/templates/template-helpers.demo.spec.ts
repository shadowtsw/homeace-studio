import { BadRequestException, ConflictException, Logger, NotFoundException } from "@nestjs/common";

import { CategoriesService } from "../../categories/categories.service";
import { HaCategoriesRepository } from "../../categories/repositories/ha-categories.repository";
import { createDemoHome } from "../../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../../demo/demo-ha.services";
import { FakeHa } from "../../demo/fake-ha";
import { MemoryOverlayRepository } from "../../demo/memory-overlay.repository";
import { HA_COMMAND } from "../../ha/ha.constants";
import type { HaEntityRegistryEntry, HaState } from "../../ha/ha.types";
import { HaTemplateHelpersRepository } from "./ha-template-helpers.repository";
import { TemplateHelpersService } from "./template-helpers.service";

const SURPLUS = "sensor.solar_surplus";
const TOO_COLD = "binary_sensor.terrace_too_cold";
const CHARGING = "switch.wallbox_charging";

/** Template helpers in the demo home, through the real repository and the demo's HA dialogs. */
function setup() {
  const fake = new FakeHa(createDemoHome());
  const ha = new DemoHaConnectionService(fake);
  const overlay = new MemoryOverlayRepository({});
  const categories = new CategoriesService(new HaCategoriesRepository(ha), overlay);
  const repository = new HaTemplateHelpersRepository(ha, new DemoHaRestService(fake));
  const service = new TemplateHelpersService(repository, categories, overlay, () =>
    Promise.resolve(),
  );

  const registryEntry = async (entityId: string) =>
    (await ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList })).find(
      (entry) => entry.entity_id === entityId,
    );
  const state = async (entityId: string) =>
    (await ha.call<HaState[]>({ type: HA_COMMAND.getStates })).find(
      (item) => item.entity_id === entityId,
    );

  return { fake, service, registryEntry, state };
}

async function refusalOf(work: Promise<unknown>): Promise<{ message: string; params: unknown }> {
  try {
    await work;
  } catch (error) {
    if (error instanceof BadRequestException) {
      const response = error.getResponse() as { message: string; params?: unknown };
      return { message: response.message, params: response.params };
    }
    throw error;
  }
  throw new Error("not refused");
}

describe("template helpers in the demo home", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("reads a sensor with its settings and template", async () => {
    const { service } = setup();

    const view = await service.settings(SURPLUS);

    expect(view).toEqual({
      kind: "sensor",
      isEditable: true,
      settings: {
        state:
          "{{ states('sensor.solar_power') | float - states('sensor.house_consumption') | float }}",
        deviceClass: "power",
        stateClass: "measurement",
        unit: "W",
      },
      lockedSettings: [],
      templates: [
        {
          field: "state",
          template:
            "{{ states('sensor.solar_power') | float - states('sensor.house_consumption') | float }}",
        },
      ],
      device: null,
    });
  });

  it("reads other kinds without settings, with every template", async () => {
    const { service } = setup();

    const view = await service.settings(CHARGING);

    expect(view.isEditable).toBe(false);
    expect(view.settings).toBeNull();
    expect(view.templates).toEqual([
      { field: "value_template", template: "{{ is_state('switch.wallbox', 'on') }}" },
    ]);
  });

  it("refuses to change the kinds that are changed in HA", async () => {
    const { service } = setup();

    const { message } = await refusalOf(service.update({ entityId: CHARGING, settings: {} }));

    expect(message).toBe("HELPER_NOT_EDITABLE");
  });

  it("refuses entities that are no template helper", async () => {
    const { service } = setup();

    expect((await refusalOf(service.settings("light.outdoor_lights"))).message).toBe(
      "HELPER_NOT_EDITABLE",
    );
    await expect(service.settings("sensor.nothing_here")).rejects.toBeInstanceOf(NotFoundException);
    expect(await service.isTemplateHelper("sensor.solar_power")).toBe(false);
    expect(await service.isTemplateHelper(SURPLUS)).toBe(true);
  });

  it("changes a sensor and keeps what it does not show", async () => {
    const { service, state } = setup();

    const view = await service.update({
      entityId: SURPLUS,
      settings: { deviceClass: "energy", stateClass: "total", unit: "kWh" },
    });

    expect(view.settings).toEqual(
      expect.objectContaining({ deviceClass: "energy", stateClass: "total", unit: "kWh" }),
    );
    expect((await state(SURPLUS))?.attributes.unit_of_measurement).toBe("kWh");
  });

  it("refuses a unit the device class does not allow, before HA sees it", async () => {
    const { service } = setup();

    const refusal = await refusalOf(
      service.update({ entityId: SURPLUS, settings: { deviceClass: "temperature" } }),
    );

    expect(refusal.message).toBe("HELPER_SETTINGS_INVALID");
    expect(refusal.params).toEqual({ field: "unit", reason: "unit" });
  });

  it("refuses an empty template and a device class of another kind", async () => {
    const { service } = setup();

    expect(
      (await refusalOf(service.update({ entityId: TOO_COLD, settings: { state: "  " } }))).params,
    ).toEqual({ field: "state", reason: "empty" });
    expect(
      (
        await refusalOf(
          service.update({ entityId: TOO_COLD, settings: { deviceClass: "temperature" } }),
        )
      ).params,
    ).toEqual({ field: "deviceClass", reason: "format" });
  });

  it("creates a binary sensor in a folder, with its state from the template", async () => {
    const { service, registryEntry, state } = setup();

    const { entityId } = await service.create({
      name: "Garden dry",
      kind: "binary_sensor",
      settings: {
        state: "{{ states('sensor.lawn_moisture') | float < 30 }}",
        deviceClass: "moisture",
      },
      categoryPath: "House/Garden",
    });

    expect(entityId).toBe("binary_sensor.garden_dry");
    const entry = await registryEntry(entityId);
    expect(entry?.platform).toBe("template");
    expect(entry?.unique_id).toBe(entry?.config_entry_id);
    expect(entry?.categories.helpers).toBeDefined();
    expect((await state(entityId))?.attributes.device_class).toBe("moisture");
    expect((await service.settings(entityId)).settings).toEqual({
      state: "{{ states('sensor.lawn_moisture') | float < 30 }}",
      deviceClass: "moisture",
    });
  });

  it("refuses kinds it does not create", async () => {
    const { service } = setup();

    const { message } = await refusalOf(
      service.create({ name: "Fan", kind: "fan", settings: { state: "{{ true }}" } }),
    );

    expect(message).toBe("TEMPLATE_KIND_UNKNOWN");
  });

  it("copies a sensor with its settings", async () => {
    const { service } = setup();

    const { entityId } = await service.copy({ entityId: SURPLUS, name: "Solar surplus (copy)" });

    expect((await service.settings(entityId)).settings).toEqual(
      (await service.settings(SURPLUS)).settings,
    );
  });

  it("deletes a template helper and its config entry", async () => {
    const { service, registryEntry } = setup();

    await service.delete(TOO_COLD);

    expect(await registryEntry(TOO_COLD)).toBeUndefined();
    expect(await service.isTemplateHelper(TOO_COLD)).toBe(false);
  });

  it("closes every dialog it opens", async () => {
    const { service, fake } = setup();

    await service.settings(SURPLUS);
    await service.update({ entityId: SURPLUS, settings: { unit: "kW" } }).catch(() => undefined);
    await service.create({ name: "X", kind: "sensor", settings: { state: "{{ 1 }}" } });

    expect(fake.openGroupDialogs).toBe(0);
  });

  it("changes a binary sensor's device class where HA's dialog has the field", async () => {
    const { service, state } = setup();

    const view = await service.update({ entityId: TOO_COLD, settings: { deviceClass: "heat" } });

    expect(view.lockedSettings).toEqual([]);
    expect(view.settings?.deviceClass).toBe("heat");
    expect((await state(TOO_COLD))?.attributes.device_class).toBe("heat");
  });

  it("takes HA's words for the form out of its texts", async () => {
    const { service } = setup();

    const words = await service.wordsIn("de");

    expect(words.fields.state).toBe("Zustand");
    expect(words.deviceClasses.sensor.power).toBe("Leistung");
    expect(words.stateClasses.measurement).toBe("Messwert");
  });
});

describe("template binary sensors on HA before 2026.5 (no device class in the options dialog)", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  function olderSetup() {
    const parts = setup();
    parts.fake.binaryDeviceClassOnlyOnCreate = true;
    return parts;
  }

  it("reads the device class from HA's registry and names it locked", async () => {
    const { service } = olderSetup();

    const view = await service.settings(TOO_COLD);

    expect(view.settings?.deviceClass).toBe("cold");
    expect(view.lockedSettings).toEqual(["deviceClass"]);
  });

  it("saves the formula and keeps the device class in HA", async () => {
    const { service, state } = olderSetup();

    const view = await service.update({ entityId: TOO_COLD, settings: { state: "{{ true }}" } });

    expect(view.settings).toEqual({ state: "{{ true }}", deviceClass: "cold" });
    expect((await state(TOO_COLD))?.attributes.device_class).toBe("cold");
  });

  it("refuses another device class instead of dropping it, and changes nothing", async () => {
    const { service, state } = olderSetup();

    const refusal = await refusalOf(
      service.update({
        entityId: TOO_COLD,
        settings: { state: "{{ true }}", deviceClass: "heat" },
      }),
    );

    expect(refusal).toEqual({
      message: "TEMPLATE_SETTING_LOCKED",
      params: { field: "deviceClass" },
    });
    expect((await state(TOO_COLD))?.attributes.device_class).toBe("cold");
    expect((await service.settings(TOO_COLD)).settings?.state).not.toBe("{{ true }}");
  });

  it("refuses taking the device class away too", async () => {
    const { service } = olderSetup();

    const { message } = await refusalOf(
      service.update({ entityId: TOO_COLD, settings: { deviceClass: null } }),
    );

    expect(message).toBe("TEMPLATE_SETTING_LOCKED");
  });

  it("copies the device class along: HA's form for a new helper has it", async () => {
    const { service, state } = olderSetup();

    const { entityId } = await service.copy({ entityId: TOO_COLD, name: "Too cold (copy)" });

    expect((await state(entityId))?.attributes.device_class).toBe("cold");
    expect((await service.settings(entityId)).settings?.deviceClass).toBe("cold");
  });

  it("creates a binary sensor with its device class and reads it back", async () => {
    const { service } = olderSetup();

    const { entityId } = await service.create({
      name: "Window open",
      kind: "binary_sensor",
      settings: { state: "{{ false }}", deviceClass: "window" },
    });

    expect((await service.settings(entityId)).settings?.deviceClass).toBe("window");
  });

  it("leaves sensors alone: their dialog has every field", async () => {
    const { service } = olderSetup();

    expect((await service.settings(SURPLUS)).lockedSettings).toEqual([]);
  });
});

describe("template helpers in the demo home: saving never overwrites a change in HA (0.17.0)", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("saves when HA still has what the tab showed, and refuses after a change in HA", async () => {
    const { service, state } = setup();
    const shown = (await service.settings(SURPLUS)).settings!;

    const saved = await service.update({
      entityId: SURPLUS,
      settings: { unit: "kW" },
      base: { ...shown },
    });
    expect(saved.settings?.unit).toBe("kW");

    // Someone else changes the unit meanwhile; the tab still starts from `saved`
    await service.update({ entityId: SURPLUS, settings: { unit: "W" } });
    const refused = service.update({
      entityId: SURPLUS,
      settings: { unit: "MW" },
      base: { ...saved.settings },
    });

    await expect(refused).rejects.toBeInstanceOf(ConflictException);
    await expect(refused).rejects.toMatchObject({
      response: { message: "FLOW_CHANGED_IN_HA", params: { entityId: SURPLUS } },
    });
    expect((await state(SURPLUS))?.attributes.unit_of_measurement).toBe("W");
  });

  // Session 146, list point 1: the first save reached HA, only its answer was lost
  it("saves again when HA already holds exactly what is sent, with the old base", async () => {
    const { service } = setup();
    const shown = (await service.settings(SURPLUS)).settings!;
    await service.update({ entityId: SURPLUS, settings: { unit: "kW" } });

    const again = await service.update({
      entityId: SURPLUS,
      settings: { unit: "kW" },
      base: { ...shown },
    });

    expect(again.settings?.unit).toBe("kW");
  });
});
