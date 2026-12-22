import { BadRequestException, Logger, NotFoundException } from "@nestjs/common";

import type { CategoriesService } from "../categories/categories.service";
import { EMPTY_OVERLAY, type Overlay } from "../overlay/overlay.model";
import type { GroupHelpersService } from "./groups/group-helpers.service";
import type { TemplateHelpersService } from "./templates/template-helpers.service";
import { HelpersService } from "./helpers.service";
import type { HelperRegistration, HelperRepository } from "./repositories/helper.repository";
import type { SwitchAsService } from "./switch-as/switch-as.service";

function setup(
  entityIdAfterAttempts: number | null,
  registration: HelperRegistration | null = null,
  stored: Record<string, unknown> | null = null,
) {
  let lookups = 0;
  const create = jest.fn().mockResolvedValue("gaestemodus");
  const remove = jest.fn().mockResolvedValue(undefined);
  const update = jest.fn().mockResolvedValue(undefined);
  const findStored = jest.fn().mockResolvedValue(stored);
  const helpers: HelperRepository = {
    create,
    remove,
    update,
    findStored,
    findRegistration: jest.fn().mockResolvedValue(registration),
    findTimeZone: jest.fn().mockResolvedValue("Europe/Berlin"),
    findEntityId: jest.fn(() => {
      lookups++;
      const isRegistered = entityIdAfterAttempts !== null && lookups >= entityIdAfterAttempts;
      return Promise.resolve(isRegistered ? "input_boolean.gaestemodus" : null);
    }),
  };
  const assign = jest.fn().mockResolvedValue(undefined);
  const cleanUp = jest.fn().mockResolvedValue(undefined);
  const categories = { assign, cleanUp } as unknown as CategoriesService;
  const overlay = {
    data: { ...structuredClone(EMPTY_OVERLAY), favorites: ["input_boolean.gaestemodus"] },
    read: () => Promise.resolve(structuredClone(overlay.data)),
    update: (change: (current: Overlay) => Overlay) => {
      overlay.data = change(structuredClone(overlay.data));
      return Promise.resolve(overlay.data);
    },
  };
  const noWait = () => Promise.resolve();
  const deleteGroup = jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined);
  const copyGroup = jest.fn().mockResolvedValue({ entityId: "light.flur_2", leftOutMembers: 1 });
  const groupHelpers = { delete: deleteGroup, copy: copyGroup } as unknown as GroupHelpersService;
  const deleteSwitchAs = jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined);
  const switchAs = { delete: deleteSwitchAs } as unknown as SwitchAsService;
  const deleteTemplate = jest.fn<Promise<void>, [string]>().mockResolvedValue(undefined);
  const copyTemplate = jest.fn().mockResolvedValue({ entityId: "sensor.warm_2" });
  const templateHelpers = {
    delete: deleteTemplate,
    copy: copyTemplate,
  } as unknown as TemplateHelpersService;
  const service = new HelpersService(
    helpers,
    categories,
    overlay,
    noWait,
    groupHelpers,
    switchAs,
    templateHelpers,
  );

  return {
    service,
    create,
    remove,
    update,
    findStored,
    assign,
    cleanUp,
    overlay,
    deleteGroup,
    deleteSwitchAs,
    copyGroup,
    deleteTemplate,
    copyTemplate,
  };
}

describe("HelpersService", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("creates the helper, waits for its entity and sorts it into the folder", async () => {
    const { service, create, assign } = setup(3);

    const result = await service.create({
      type: "input_boolean",
      name: " Gästemodus ",
      categoryPath: "Haus",
    });

    expect(result).toEqual({ entityId: "input_boolean.gaestemodus" });
    expect(create).toHaveBeenCalledWith({ type: "input_boolean", payload: { name: "Gästemodus" } });
    expect(assign).toHaveBeenCalledWith({
      entityId: "input_boolean.gaestemodus",
      scope: "helpers",
      currentCategoryId: null,
      targetPath: "Haus",
    });
  });

  it("skips the folder when none is given", async () => {
    const { service, assign } = setup(1);

    await service.create({ type: "input_button", name: "Klingel" });

    expect(assign).not.toHaveBeenCalled();
  });

  it("falls back to the usual entity ID scheme when the entity never shows up", async () => {
    const { service, assign } = setup(null);

    const result = await service.create({ type: "input_boolean", name: "X", categoryPath: "Haus" });

    expect(result).toEqual({ entityId: "input_boolean.gaestemodus" });
    expect(assign).not.toHaveBeenCalled();
  });

  it("rejects invalid settings before anything is created in HA", async () => {
    const { service, create } = setup(1);
    const dto = { type: "input_number" as const, name: "X", settings: { min: 5, max: 1 } };

    await expect(service.create(dto)).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it("deletes a storage helper, its extras and its emptied category", async () => {
    const registration = {
      platform: "input_boolean",
      uniqueId: "gaestemodus",
      categoryId: "cat-1",
    };
    const { service, remove, cleanUp, overlay } = setup(1, registration);

    await service.delete("input_boolean.gaestemodus");

    expect(remove).toHaveBeenCalledWith({ type: "input_boolean", helperId: "gaestemodus" });
    expect(cleanUp).toHaveBeenCalledWith({ scope: "helpers", categoryId: "cat-1" });
    expect(overlay.data.favorites).toEqual([]);
  });

  it("hands group helpers to their own delete, which checks them itself", async () => {
    const group = { platform: "group", uniqueId: "01JDXQ2V3W4X5Y6Z7A8B9C0D1E", categoryId: null };
    const { service, remove, deleteGroup } = setup(1, group);

    await service.delete("light.flur");

    expect(deleteGroup).toHaveBeenCalledWith("light.flur");
    expect(remove).not.toHaveBeenCalled();
  });

  it("hands 'Schalter als …' helpers to their own delete, which checks them itself", async () => {
    const helper = {
      platform: "switch_as_x",
      uniqueId: "01JDXQ2V3W4X5Y6Z7A8B9C0D1E",
      categoryId: null,
    };
    const { service, remove, deleteGroup, deleteSwitchAs } = setup(1, helper);

    await service.delete("light.outlet_1");

    expect(deleteSwitchAs).toHaveBeenCalledWith("light.outlet_1");
    expect(deleteGroup).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("hands template helpers to their own checks", async () => {
    const template = { platform: "template", uniqueId: "abc", categoryId: null };
    const { service, remove, deleteTemplate } = setup(1, template);

    await service.delete("sensor.pv");

    expect(deleteTemplate).toHaveBeenCalledWith("sensor.pv");
    expect(remove).not.toHaveBeenCalled();
  });

  it("refuses to delete other config-entry helpers and unknown entities", async () => {
    const meter = { platform: "utility_meter", uniqueId: "abc", categoryId: null };
    const { service: meterService, remove } = setup(1, meter);
    const { service: unknownService } = setup(1, null);

    await expect(meterService.delete("sensor.pv")).rejects.toBeInstanceOf(BadRequestException);
    await expect(unknownService.delete("input_boolean.nope")).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(remove).not.toHaveBeenCalled();
  });

  describe("settings", () => {
    const numberHelper: HelperRegistration = {
      platform: "input_number",
      uniqueId: "helligkeit",
      categoryId: null,
    };
    const stored = {
      id: "helligkeit",
      name: "Helligkeit",
      icon: "mdi:brightness-6",
      min: 10,
      max: 100,
      step: 5,
      mode: "slider",
      unit_of_measurement: "%",
      initial: 30,
    };

    it("reads the settings of a storage helper as the form shows them", async () => {
      const { service } = setup(1, numberHelper, stored);

      await expect(service.settings("input_number.helligkeit")).resolves.toEqual({
        type: "input_number",
        settings: { min: 10, max: 100, step: 5, mode: "slider", unitOfMeasurement: "%" },
      });
    });

    it("saves the whole helper: unchanged fields go along, the id goes as <type>_id", async () => {
      const { service, update } = setup(1, numberHelper, stored);

      await service.updateSettings({
        entityId: "input_number.helligkeit",
        settings: {
          min: 0,
          max: 255,
          step: 1,
          mode: "box",
          unitOfMeasurement: "",
        },
      });

      expect(update).toHaveBeenCalledWith({
        type: "input_number",
        helperId: "helligkeit",
        payload: {
          name: "Helligkeit",
          icon: "mdi:brightness-6",
          initial: 30,
          min: 0,
          max: 255,
          step: 1,
          mode: "box",
        },
      });
    });

    it("refuses invalid settings with the field", async () => {
      const { service, update } = setup(1, numberHelper, stored);

      await expect(
        service.updateSettings({
          entityId: "input_number.helligkeit",
          settings: { min: 50, max: 20 },
        }),
      ).rejects.toMatchObject({
        response: { message: "HELPER_SETTINGS_INVALID", params: { field: "max" } },
      });
      expect(update).not.toHaveBeenCalled();
    });

    // What the form showed as HA's settings (GET .../settings)
    const shown = { min: 10, max: 100, step: 5, mode: "slider", unitOfMeasurement: "%" };

    it("saves when HA still has the settings the edits started from (0.17.0)", async () => {
      const { service, update } = setup(1, numberHelper, stored);

      await service.updateSettings({
        entityId: "input_number.helligkeit",
        settings: { ...shown, max: 200 },
        base: { unitOfMeasurement: "%", mode: "slider", step: 5, max: 100, min: 10 },
      });

      expect(update).toHaveBeenCalledTimes(1);
    });

    it("refuses with FLOW_CHANGED_IN_HA when HA has other settings, writes nothing (0.17.0)", async () => {
      const { service, update } = setup(1, numberHelper, stored);

      await expect(
        service.updateSettings({
          entityId: "input_number.helligkeit",
          settings: { ...shown, max: 200 },
          // The form loaded max 80; HA's dialog changed it to 100 meanwhile
          base: { ...shown, max: 80 },
        }),
      ).rejects.toMatchObject({
        response: {
          message: "FLOW_CHANGED_IN_HA",
          params: { entityId: "input_number.helligkeit" },
        },
      });
      expect(update).not.toHaveBeenCalled();
    });

    // Session 146, list point 1: the first save reached HA, only its answer was lost
    it("saves again when HA already holds exactly what is sent, with the old base", async () => {
      const { service, update } = setup(1, numberHelper, stored);

      await service.updateSettings({
        entityId: "input_number.helligkeit",
        // HA has max 100 by now, which is what the form sends again; it started from max 80
        settings: { ...shown },
        base: { ...shown, max: 80 },
      });

      expect(update).toHaveBeenCalledTimes(1);
    });

    it("refuses config-entry helpers like template sensors", async () => {
      const { service } = setup(1, { platform: "template", uniqueId: "x", categoryId: null });

      await expect(service.settings("sensor.pv_surplus")).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it("hands group helpers to their own copy and says how many members it left out", async () => {
      const group = { platform: "group", uniqueId: "01JDXQ2V3W4X5Y6Z7A8B9C0D1E", categoryId: null };
      const { service, create, copyGroup } = setup(1, group);

      const copy = await service.copy({
        entityId: "light.flur",
        name: "Flur 2",
        categoryPath: "Haus",
      });

      expect(copy).toEqual({ entityId: "light.flur_2", leftOutMembers: 1 });
      expect(copyGroup).toHaveBeenCalledWith({
        entityId: "light.flur",
        name: "Flur 2",
        categoryPath: "Haus",
      });
      expect(create).not.toHaveBeenCalled();
    });

    it("copies a helper with all its settings and a new name into the folder", async () => {
      const { service, create, assign } = setup(1, numberHelper, stored);

      await service.copy({
        entityId: "input_number.helligkeit",
        name: "Helligkeit (Kopie)",
        categoryPath: "Haus/Terrasse",
      });

      expect(create).toHaveBeenCalledWith({
        type: "input_number",
        payload: {
          name: "Helligkeit (Kopie)",
          icon: "mdi:brightness-6",
          min: 10,
          max: 100,
          step: 5,
          mode: "slider",
          unit_of_measurement: "%",
          initial: 30,
        },
      });
      expect(assign).toHaveBeenCalledWith(
        expect.objectContaining({ scope: "helpers", targetPath: "Haus/Terrasse" }),
      );
    });
  });
});
