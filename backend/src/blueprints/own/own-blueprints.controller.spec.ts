import { OwnBlueprintsController } from "./own-blueprints.controller";
import { DEFAULT_COPY_LANGUAGE } from "./frozen-copy";
import type { OwnBlueprintsService } from "./own-blueprints.service";

const ANNA = { "x-remote-user-id": "u1", "x-remote-user-name": "anna" };
const anna = { id: "u1", name: "anna" };

function setup() {
  const service = {
    create: jest.fn().mockResolvedValue({}),
    versions: jest.fn().mockResolvedValue({}),
    behind: jest.fn().mockResolvedValue([]),
    version: jest.fn().mockResolvedValue({}),
    plan: jest.fn().mockResolvedValue({}),
    update: jest.fn().mockResolvedValue({}),
    restoreCopy: jest.fn().mockResolvedValue("homeace/mine_v1.yaml"),
    moveFlow: jest.fn().mockResolvedValue({}),
    adoptFlow: jest.fn().mockResolvedValue({}),
  };
  const controller = new OwnBlueprintsController(service as unknown as OwnBlueprintsService);
  return { service, controller };
}

const recipe = { name: "Mine" };
const ref = { domain: "automation", path: "homeace/mine.yaml" } as const;

describe("OwnBlueprintsController", () => {
  it("creates an own blueprint for the person", async () => {
    const { service, controller } = setup();

    await controller.create({ recipe, note: "first", fromEntityId: "automation.a" }, ANNA);

    expect(service.create).toHaveBeenCalledWith({
      recipe,
      note: "first",
      fromEntityId: "automation.a",
      user: anna,
    });
  });

  it("reads versions, the automations behind and one version by the query", async () => {
    const { service, controller } = setup();

    await controller.versions(ref);
    await controller.behind(ref);
    await controller.version({ ...ref, number: 2 });

    expect(service.versions).toHaveBeenCalledWith(ref);
    expect(service.behind).toHaveBeenCalledWith(ref);
    expect(service.version).toHaveBeenCalledWith({ ...ref, number: 2 });
  });

  it("plans the next version without a person when HA names none", async () => {
    const { service, controller } = setup();

    await controller.plan({ ...ref, recipe, note: "n" }, {});

    expect(service.plan).toHaveBeenCalledWith({ ...ref, recipe, note: "n", user: undefined });
  });

  describe("update", () => {
    it("drops nothing and writes the copy in the default language unless told otherwise", async () => {
      const { service, controller } = setup();

      await controller.update({ ...ref, recipe, note: "n", stayOn: ["automation.old"] }, ANNA);

      expect(service.update).toHaveBeenCalledWith({
        ...ref,
        recipe,
        note: "n",
        stayOn: ["automation.old"],
        allowDrop: [],
        language: DEFAULT_COPY_LANGUAGE,
        user: anna,
      });
    });

    it("takes the versions to drop and the language from the request", async () => {
      const { service, controller } = setup();

      await controller.update(
        { ...ref, recipe, note: "n", stayOn: [], allowDrop: [2], language: "de" },
        ANNA,
      );

      expect(service.update).toHaveBeenCalledWith(
        expect.objectContaining({ allowDrop: [2], language: "de" }),
      );
    });
  });

  it("restores a frozen copy and answers with its path", async () => {
    const { service, controller } = setup();

    await expect(controller.restoreCopy({ ...ref, number: 1 })).resolves.toEqual({
      path: "homeace/mine_v1.yaml",
    });
    expect(service.restoreCopy).toHaveBeenCalledWith({
      ...ref,
      number: 1,
      language: DEFAULT_COPY_LANGUAGE,
    });
  });

  it("moves a flow onto a version for the person", async () => {
    const { service, controller } = setup();

    await controller.move("automation.flur", { number: 2, values: { a: 1 } }, ANNA);

    expect(service.moveFlow).toHaveBeenCalledWith({
      entityId: "automation.flur",
      number: 2,
      values: { a: 1 },
      user: anna,
    });
  });

  describe("adopt", () => {
    it("allows a different run only when the request says exactly true", async () => {
      const { service, controller } = setup();
      const dto = { ...ref, values: {} };

      await controller.adopt("automation.flur", dto, ANNA);
      await controller.adopt("automation.flur", { ...dto, allowDifferent: false }, ANNA);
      await controller.adopt("automation.flur", { ...dto, allowDifferent: true }, ANNA);

      const allowed = service.adoptFlow.mock.calls.map(
        ([options]: [{ allowDifferent: boolean }]) => options.allowDifferent,
      );
      expect(allowed).toEqual([false, false, true]);
    });

    it("passes the entity, the blueprint and the values on", async () => {
      const { service, controller } = setup();

      await controller.adopt("automation.flur", { ...ref, values: { a: 1 } }, {});

      expect(service.adoptFlow).toHaveBeenCalledWith({
        entityId: "automation.flur",
        ...ref,
        values: { a: 1 },
        allowDifferent: false,
        user: undefined,
      });
    });
  });
});
