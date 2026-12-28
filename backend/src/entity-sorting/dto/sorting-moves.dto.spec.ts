import "reflect-metadata";

import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { SortingMovesDto, SortingUndoDto } from "./sorting-moves.dto";

/** Like the global ValidationPipe: the names of the fields that are refused. */
async function refused(dto: new () => object, plain: object): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, plain), { whitelist: true });
  return errors.map((error) => error.property);
}

const FORGED = "x\n[Nest] 1 - LOG [EntitySorting] forged line";

describe("SortingMovesDto", () => {
  const moves = (entityId: unknown) => ({
    runId: "run-1",
    moves: [{ entityId, categoryPath: "Haus" }],
  });

  it("takes every entity ID HA can have, a domain with a digit too", async () => {
    expect(await refused(SortingMovesDto, moves("light.kitchen"))).toEqual([]);
    expect(await refused(SortingMovesDto, moves("3d_printer.nozzle"))).toEqual([]);
  });

  it("refuses anything else: a line break, a path, upper case, no text", async () => {
    for (const entityId of [FORGED, "../entries/x", "Light.Kitchen", "light kitchen", 42, ""]) {
      expect(await refused(SortingMovesDto, moves(entityId))).toEqual(["moves"]);
    }
    expect(await refused(SortingMovesDto, moves(`light.${"a".repeat(250)}`))).toEqual(["moves"]);
  });
});

describe("SortingMovesDto: HA's own ID", () => {
  const moves = (registryId: unknown) => ({
    runId: "run-1",
    moves: [{ entityId: "light.kitchen", registryId, categoryPath: null }],
  });

  it("takes one, or none from a page of an older version", async () => {
    expect(await refused(SortingMovesDto, moves("a1b2c3"))).toEqual([]);
    expect(await refused(SortingMovesDto, moves(undefined))).toEqual([]);
  });

  it("refuses anything but a short text", async () => {
    for (const registryId of [42, {}, ["a"], "a".repeat(65)]) {
      expect(await refused(SortingMovesDto, moves(registryId))).toEqual(["moves"]);
    }
  });
});

describe("SortingUndoDto", () => {
  it("takes entity IDs and refuses anything else", async () => {
    expect(await refused(SortingUndoDto, { runId: "run-1", entityIds: ["sensor.a"] })).toEqual([]);
    expect(
      await refused(SortingUndoDto, { runId: "run-1", entityIds: ["sensor.a", FORGED] }),
    ).toEqual(["entityIds"]);
    expect(await refused(SortingUndoDto, { runId: "run-1", entityIds: ["../x"] })).toEqual([
      "entityIds",
    ]);
  });
});
