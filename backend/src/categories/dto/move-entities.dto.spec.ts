import "reflect-metadata";

import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { ENTITY_MOVE_MAX } from "../categories.constants";
import { MoveEntitiesDto } from "./move-entities.dto";

/** Like the global ValidationPipe: unknown keys are stripped. */
async function errorsOf(plain: object): Promise<string[]> {
  const errors = await validate(plainToInstance(MoveEntitiesDto, plain), { whitelist: true });

  return errors.map((error) => error.property);
}

const ids = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `sensor.s${index}`);

describe("MoveEntitiesDto", () => {
  it("takes up to 100 entity IDs into a folder or out of it", async () => {
    expect(
      await errorsOf({ entityIds: ids(ENTITY_MOVE_MAX), categoryPath: "Haus/Keller" }),
    ).toEqual([]);
    expect(await errorsOf({ entityIds: ["light.flur"], categoryPath: null })).toEqual([]);
  });

  it("refuses 101 IDs, an empty list, the same ID twice and anything that is no entity ID", async () => {
    const results = await Promise.all([
      errorsOf({ entityIds: ids(ENTITY_MOVE_MAX + 1), categoryPath: "Haus" }),
      errorsOf({ entityIds: [], categoryPath: "Haus" }),
      errorsOf({ entityIds: ["light.flur", "light.flur"], categoryPath: "Haus" }),
      errorsOf({ entityIds: ["light.flur", "../entries/x"], categoryPath: "Haus" }),
      errorsOf({ entityIds: ["Light.Flur"], categoryPath: "Haus" }),
      errorsOf({ entityIds: [42], categoryPath: "Haus" }),
      errorsOf({ entityIds: "light.flur", categoryPath: "Haus" }),
    ]);

    for (const errors of results) expect(errors).toEqual(["entityIds"]);
  });

  it("takes HA's own IDs as short texts only", async () => {
    const withIds = (registryIds: unknown) =>
      errorsOf({ entityIds: ["light.flur"], categoryPath: null, registryIds });

    expect(await withIds(["0f3c"])).toEqual([]);
    expect(await withIds([""])).toEqual([]);
    for (const wrong of ["0f3c", [7], ["x".repeat(65)], Array(ENTITY_MOVE_MAX + 1).fill("a")])
      expect(await withIds(wrong)).toEqual(["registryIds"]);
  });

  it("refuses a missing, empty, too long or non-text folder", async () => {
    const results = await Promise.all([
      errorsOf({ entityIds: ["light.flur"] }),
      errorsOf({ entityIds: ["light.flur"], categoryPath: "" }),
      errorsOf({ entityIds: ["light.flur"], categoryPath: "x".repeat(256) }),
      errorsOf({ entityIds: ["light.flur"], categoryPath: 7 }),
    ]);

    for (const errors of results) expect(errors).toEqual(["categoryPath"]);
  });
});
