import { OwnBlueprintsController } from "./own-blueprints.controller";
import { DEFAULT_COPY_LANGUAGE } from "./frozen-copy";
import type { OwnAsksService } from "./own-asks.service";
import type { OwnBlueprintsService } from "./own-blueprints.service";
import type { OwnHistoryRestartService } from "./own-history-restart.service";
import type { OwnNamesService } from "./own-names.service";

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
  const restarts = { restart: jest.fn().mockResolvedValue({ keptAs: null }) };
  const names = { names: jest.fn().mockResolvedValue({ unknownName: null, nameHints: [] }) };
  const asks = { asks: jest.fn().mockResolvedValue([]) };
  const controller = new OwnBlueprintsController(
    service as unknown as OwnBlueprintsService,
    restarts as unknown as OwnHistoryRestartService,
    names as unknown as OwnNamesService,
    asks as unknown as OwnAsksService,
  );
  return { service, controller, restarts, names, asks };
}

const recipe = { name: "Mine" };
const ref = { domain: "automation", path: "homeace/mine.yaml" } as const;

describe("OwnBlueprintsController", () => {
  it("answers which automations ask for trigger IDs (Session 140)", async () => {
    const { controller, asks } = setup();

    await controller.asks(ref);

    expect(asks.asks).toHaveBeenCalledWith(ref);
  });

  it("creates an own blueprint for the person", async () => {
    const { service, controller } = setup();

    await controller.create({ recipe, note: "first", fromEntityId: "automation.a" }, anna);

    expect(service.create).toHaveBeenCalledWith({
      recipe,
      note: "first",
      fromEntityId: "automation.a",
      user: anna,
    });
  });

  it("asks about the names of a new one's trigger formulas with the recipe alone (Fund 86)", async () => {
    const { controller, names } = setup();

    await expect(controller.nameCheck({ recipe })).resolves.toEqual({
      unknownName: null,
      nameHints: [],
    });
    expect(names.names).toHaveBeenCalledWith(recipe);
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

    await controller.plan({ ...ref, recipe, note: "n" }, undefined);

    expect(service.plan).toHaveBeenCalledWith({
      ...ref,
      recipe,
      note: "n",
      checkFlows: false,
      user: undefined,
    });
  });

  describe("update", () => {
    it("drops nothing and writes the copy in the default language unless told otherwise", async () => {
      const { service, controller } = setup();

      await controller.update({ ...ref, recipe, note: "n", stayOn: ["automation.old"] }, anna);

      expect(service.update).toHaveBeenCalledWith({
        ...ref,
        recipe,
        note: "n",
        stayOn: ["automation.old"],
        allowDrop: [],
        allowUnreadable: false,
        language: DEFAULT_COPY_LANGUAGE,
        user: anna,
      });
    });

    it("takes the versions to drop, the confirmed overwrite and the language from the request", async () => {
      const { service, controller } = setup();

      await controller.update(
        {
          ...ref,
          recipe,
          note: "n",
          stayOn: [],
          allowDrop: [2],
          allowUnreadable: true,
          language: "de",
        },
        anna,
      );

      expect(service.update).toHaveBeenCalledWith(
        expect.objectContaining({ allowDrop: [2], allowUnreadable: true, language: "de" }),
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

    await controller.move("automation.flur", { number: 2, values: { a: 1 }, base: { a: 0 } }, anna);

    expect(service.moveFlow).toHaveBeenCalledWith({
      entityId: "automation.flur",
      number: 2,
      values: { a: 1 },
      base: { a: 0 },
      user: anna,
    });
  });

  describe("adopt", () => {
    it("allows a different run only when the request says exactly true", async () => {
      const { service, controller } = setup();
      const dto = { ...ref, values: {} };

      await controller.adopt("automation.flur", dto, anna);
      await controller.adopt("automation.flur", { ...dto, allowDifferent: false }, anna);
      await controller.adopt("automation.flur", { ...dto, allowDifferent: true }, anna);

      const allowed = service.adoptFlow.mock.calls.map(
        ([options]: [{ allowDifferent: boolean }]) => options.allowDifferent,
      );
      expect(allowed).toEqual([false, false, true]);
    });

    it("passes the entity, the blueprint and the values on", async () => {
      const { service, controller } = setup();

      await controller.adopt("automation.flur", { ...ref, values: { a: 1 } }, undefined);

      expect(service.adoptFlow).toHaveBeenCalledWith({
        entityId: "automation.flur",
        ...ref,
        values: { a: 1 },
        allowDifferent: false,
        user: undefined,
      });
    });
  });

  it("starts the version history anew by the blueprint, never by a file name (finding 6 v2)", async () => {
    const { controller, restarts } = setup();

    await controller.restart(ref);

    expect(restarts.restart).toHaveBeenCalledWith(ref);
  });
});
