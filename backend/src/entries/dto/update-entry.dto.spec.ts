import "reflect-metadata";

import { BadRequestException, ValidationPipe } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { VALIDATION_PIPE_OPTIONS } from "../../common/pipes/validation-pipe.options";
import { LABEL_LIST_REQUEST_MAX } from "../../labels/labels.constants";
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

  it("refuses a huge label list and odd label IDs; whether 51 fit decides the service", async () => {
    const many = Array.from({ length: LABEL_LIST_REQUEST_MAX + 1 }, (_, index) => `label_${index}`);
    expect(await refused({ labelIds: many.slice(0, 51) })).toEqual([]);
    expect(await refused({ labelIds: many })).toEqual(["labelIds"]);
    expect(await refused({ labelIds: ["ok", "x".repeat(129)] })).toEqual(["labelIds"]);
    expect(await refused({ labelIds: ["../x"] })).toEqual(["labelIds"]);
    expect(await refused({ labelIds: [42] })).toEqual(["labelIds"]);
  });
});

describe("UpdateEntryDto: the name, which goes into the entry's file too", () => {
  const pipe = new ValidationPipe(VALIDATION_PIPE_OPTIONS);
  const char = (code: number) => String.fromCharCode(code);

  /** What the global ValidationPipe answers for this body, or null when it takes it. */
  async function answer(body: object): Promise<unknown> {
    try {
      await pipe.transform(body, { type: "body", metatype: UpdateEntryDto });
      return null;
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      return (error as BadRequestException).getResponse();
    }
  }

  it("takes a plain name, umlauts and emoji included, and null or blank for the default", async () => {
    expect(await refused({ name: "Flur aus – Küche 🌙" })).toEqual([]);
    expect(await refused({ name: null })).toEqual([]);
    expect(await refused({ name: "" })).toEqual([]);
  });

  it("refuses control characters with words of its own", async () => {
    for (const code of [0x00, 0x09, 0x0a, 0x0d, 0x1b, 0x7f, 0x85]) {
      expect(await answer({ name: `Flur${char(code)}aus` })).toMatchObject({
        message: "ENTRY_NAME_CHARACTERS",
        fields: [{ field: "name" }],
      });
    }
  });

  it("refuses half a character pair, which HA could not write", async () => {
    expect(await refused({ name: `Flur ${char(0xd83c)}` })).toEqual(["name"]);
    expect(await refused({ name: `${char(0xdf19)} Flur` })).toEqual(["name"]);
    expect(await answer({ name: `Flur ${char(0xd83c)}` })).toMatchObject({
      message: "ENTRY_NAME_CHARACTERS",
    });
  });
});
