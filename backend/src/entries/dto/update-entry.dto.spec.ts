import "reflect-metadata";

import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { UpdateEntryDto } from "./update-entry.dto";

/** Like the global ValidationPipe: the names of the fields that are refused. */
async function refused(plain: object): Promise<string[]> {
  const errors = await validate(plainToInstance(UpdateEntryDto, plain), { whitelist: true });
  return errors.map((error) => error.property);
}

describe("UpdateEntryDto", () => {
  it("takes the area and label IDs HA has: words, old hex IDs and ULIDs", async () => {
    expect(await refused({ areaId: "wohnzimmer_2", labelIds: ["urlaub", "01JF8Z3Q9K"] })).toEqual(
      [],
    );
    expect(await refused({ areaId: "9f86d081884c7d659a2feaa0c55ad015" })).toEqual([]);
  });

  it("takes null for no area of its own, and an empty label list", async () => {
    expect(await refused({ areaId: null, labelIds: [] })).toEqual([]);
  });

  it("refuses an area ID that HA could not have", async () => {
    expect(await refused({ areaId: "a".repeat(129) })).toEqual(["areaId"]);
    expect(await refused({ areaId: "küche" })).toEqual(["areaId"]);
    expect(await refused({ areaId: "" })).toEqual(["areaId"]);
  });

  it("refuses more labels than an entity may have, and odd label IDs", async () => {
    const many = Array.from({ length: 51 }, (_, index) => `label_${index}`);
    expect(await refused({ labelIds: many.slice(0, 50) })).toEqual([]);
    expect(await refused({ labelIds: many })).toEqual(["labelIds"]);
    expect(await refused({ labelIds: ["ok", "x".repeat(129)] })).toEqual(["labelIds"]);
    expect(await refused({ labelIds: ["../x"] })).toEqual(["labelIds"]);
    expect(await refused({ labelIds: [42] })).toEqual(["labelIds"]);
  });
});
