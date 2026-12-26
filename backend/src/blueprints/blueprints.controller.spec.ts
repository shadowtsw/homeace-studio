import { BlueprintsController } from "./blueprints.controller";
import type { BlueprintListRow } from "./blueprints.model";
import type { BlueprintsService } from "./blueprints.service";
import type { ImportReplaceService } from "./import-replace.service";
import type { OwnBlueprintsService } from "./own/own-blueprints.service";
import type { OwnVersionMarksService } from "./own/own-version-marks";
import type { BlueprintStandStillService } from "./stand-still.service";

function setup() {
  const blueprints = {
    list: jest.fn(),
    read: jest.fn(),
    users: jest.fn(),
    preview: jest.fn(),
    readYamlValue: jest.fn(),
    importText: jest.fn(),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const own = { delete: jest.fn().mockResolvedValue(undefined) };
  const standStill = { uncounted: jest.fn().mockResolvedValue([]) };
  const marks = {
    marks: jest.fn().mockResolvedValue({ automation: new Map(), script: new Map() }),
  };
  const replacing = { plan: jest.fn().mockResolvedValue([]), replace: jest.fn() };
  const controller = new BlueprintsController(
    blueprints as unknown as BlueprintsService,
    own as unknown as OwnBlueprintsService,
    standStill as unknown as BlueprintStandStillService,
    marks as unknown as OwnVersionMarksService,
    replacing as unknown as ImportReplaceService,
  );
  return { blueprints, own, standStill, marks, replacing, controller };
}

describe("BlueprintsController", () => {
  describe("list", () => {
    it("hands what stands still or is disabled to the list and puts the version marks on the rows", async () => {
      const { blueprints, standStill, marks, controller } = setup();
      const still = [{ entityId: "automation.a" }];
      standStill.uncounted.mockResolvedValue(still);
      const mark = { number: 2, latest: 3, mainPath: "homeace/mine.yaml", name: "Mine" };
      marks.marks.mockResolvedValue({
        automation: new Map([["homeace/mine.yaml", mark]]),
        script: new Map(),
      });
      const rows = [
        { path: "homeace/mine.yaml", domain: "automation", isOwn: true, isMissing: false },
        { path: "community/x.yaml", domain: "automation", isOwn: false, isMissing: false },
      ] as BlueprintListRow[];
      blueprints.list.mockResolvedValue(rows);

      const result = await controller.list();

      expect(blueprints.list).toHaveBeenCalledWith(still);
      // The rows too: frozen copies no history knows are found by their files (Fund 118)
      expect(marks.marks).toHaveBeenCalledWith(rows);
      expect(result[0]).toEqual({ ...rows[0], version: mark });
      expect(result[1]).toEqual(rows[1]);
    });
  });

  describe("reading and checking", () => {
    it("reads and lists the users of the blueprint the query names", async () => {
      const { blueprints, controller } = setup();
      const ref = { domain: "automation", path: "x/y.yaml" } as const;
      blueprints.read.mockResolvedValue({ isOk: true });
      blueprints.users.mockResolvedValue(["automation.a"]);

      await expect(controller.read(ref)).resolves.toEqual({ isOk: true });
      await expect(controller.users(ref)).resolves.toEqual(["automation.a"]);
      expect(blueprints.read).toHaveBeenCalledWith(ref);
      expect(blueprints.users).toHaveBeenCalledWith(ref);
    });

    it("checks a text and a YAML value without saving", async () => {
      const { blueprints, controller } = setup();
      blueprints.preview.mockResolvedValue({ isOk: false });
      blueprints.readYamlValue.mockResolvedValue({ isOk: true });

      await expect(controller.preview({ text: "blueprint: {}" })).resolves.toEqual({ isOk: false });
      await expect(controller.yamlValue({ text: "a: 1" })).resolves.toEqual({ isOk: true });
      expect(blueprints.preview).toHaveBeenCalledWith("blueprint: {}");
      expect(blueprints.readYamlValue).toHaveBeenCalledWith("a: 1");
    });
  });

  describe("import", () => {
    const dto = { text: "blueprint: {}", path: "community/x.yaml", sourceUrl: "https://x.test/a" };

    it("passes the text, the path and the source link on", async () => {
      const { blueprints, controller } = setup();
      blueprints.importText.mockResolvedValue({ path: dto.path });

      await controller.import(dto);

      expect(blueprints.importText).toHaveBeenCalledWith({ ...dto, allowOverride: false });
    });

    it("replaces through the check of the automations on it (0.17.3, Fund 82)", async () => {
      const { blueprints, replacing, controller } = setup();

      await controller.import({ ...dto, allowOverride: true, allowStill: ["automation.a"] });
      await controller.import({ ...dto, allowOverride: true });
      await controller.planReplace({ text: dto.text, path: dto.path });

      expect(replacing.replace).toHaveBeenNthCalledWith(1, {
        ...dto,
        allowStill: ["automation.a"],
      });
      expect(replacing.replace).toHaveBeenNthCalledWith(2, { ...dto, allowStill: [] });
      expect(replacing.plan).toHaveBeenCalledWith({ text: dto.text, path: dto.path });
      expect(blueprints.importText).not.toHaveBeenCalled();
    });

    it("overrides a file only when the request says exactly true", async () => {
      const { blueprints, controller } = setup();

      await controller.import(dto);
      await controller.import({ ...dto, allowOverride: false });

      expect(blueprints.importText).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ allowOverride: false }),
      );
      expect(blueprints.importText).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ allowOverride: false }),
      );
    });
  });

  describe("delete", () => {
    it("takes an own file through its versions", async () => {
      const { blueprints, own, controller } = setup();
      const ref = { domain: "automation", path: "homeace/mine.yaml" } as const;

      await expect(controller.delete(ref)).resolves.toBeNull();

      expect(own.delete).toHaveBeenCalledWith(ref);
      expect(blueprints.delete).not.toHaveBeenCalled();
    });

    it("deletes any other file directly", async () => {
      const { blueprints, own, controller } = setup();
      const ref = { domain: "script", path: "community/x.yaml" } as const;

      await expect(controller.delete(ref)).resolves.toBeNull();

      expect(blueprints.delete).toHaveBeenCalledWith(ref);
      expect(own.delete).not.toHaveBeenCalled();
    });
  });
});
