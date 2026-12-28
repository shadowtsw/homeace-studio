import type { CategoriesService } from "src/categories/categories.service";
import { EntityFoldersController } from "src/categories/entity-folders.controller";
import { EntitiesController } from "src/entities/entities.controller";
import type { EntitiesService } from "src/entities/entities.service";
import type { HaConnectionService } from "src/ha/ha-connection.service";
import { SameEntriesService } from "./same-entries.service";

/** Several ticked entities at once: the one handed on in HA is left alone and named, the rest goes on. */
describe("several entities at once, one entity ID handed on", () => {
  const ha = {
    call: () =>
      Promise.resolve([
        { entity_id: "light.a", id: "foreign" },
        { entity_id: "light.b", id: "two" },
      ]),
  } as unknown as HaConnectionService;
  const sameEntries = new SameEntriesService(ha);
  const ticked = { entityIds: ["light.a", "light.b"], registryIds: ["one", "two"] };

  it("changes the others", async () => {
    const updateMany = jest.fn(({ entityIds }: { entityIds: string[] }) =>
      Promise.resolve(entityIds.map((entityId) => ({ entityId, isOk: true }))),
    );
    const controller = new EntitiesController(
      { updateMany } as unknown as EntitiesService,
      sameEntries,
    );
    const changes = { isDisabled: true };

    expect(await controller.bulk({ ...ticked, changes })).toEqual([
      {
        entityId: "light.a",
        isOk: false,
        message: "ENTRY_HANDED_ON_CHANGE",
        params: { entityId: "light.a" },
      },
      { entityId: "light.b", isOk: true },
    ]);
    expect(updateMany).toHaveBeenCalledWith({ entityIds: ["light.b"], changes });
  });

  it("moves the others", async () => {
    const moveEntitiesTo = jest.fn(({ entityIds }: { entityIds: string[] }) =>
      Promise.resolve(entityIds.map((entityId) => ({ entityId, status: "moved" as const }))),
    );
    const controller = new EntityFoldersController(
      { moveEntitiesTo } as unknown as CategoriesService,
      sameEntries,
    );

    expect(await controller.moveMany({ ...ticked, categoryPath: "Haus" })).toEqual([
      { entityId: "light.a", status: "handedOn" },
      { entityId: "light.b", status: "moved" },
    ]);
    expect(moveEntitiesTo).toHaveBeenCalledWith({ entityIds: ["light.b"], targetPath: "Haus" });
  });
});
