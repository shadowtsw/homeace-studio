import "reflect-metadata";

import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { ALIGN_NAMES_MAX } from "../../core/entries/alignNames";
import { AlignNamesDto } from "./align-names.dto";

const row = { entityId: "script.flur", name: "Eingang aus", alias: "Flur aus" };

async function errorsOf(body: unknown): Promise<string[]> {
  const dto = plainToInstance(AlignNamesDto, body);
  const errors = await validate(dto, { whitelist: true });
  return errors.flatMap((error) => [
    error.property,
    ...(error.children ?? []).flatMap((child) => (child.children ?? []).map((c) => c.property)),
  ]);
}

describe('AlignNamesDto (input of "Angleichen", checked strictly)', () => {
  it("takes up to the limit of rows with an entity ID, a name and the name in the file", async () => {
    const rows = Array.from({ length: ALIGN_NAMES_MAX }, () => row);
    expect(await errorsOf({ items: rows })).toEqual([]);
  });

  it("refuses an empty list, one row more than the limit and rows that are not an entity", async () => {
    expect(await errorsOf({ items: [] })).toEqual(["items"]);
    expect(
      await errorsOf({ items: Array.from({ length: ALIGN_NAMES_MAX + 1 }, () => row) }),
    ).toEqual(["items"]);
    expect(await errorsOf({ items: [{ ...row, entityId: "../../etc" }] })).toContain("entityId");
    expect(await errorsOf({ items: [{ ...row, alias: 5 }] })).toContain("alias");
    expect(await errorsOf({ items: [{ entityId: "script.flur" }] })).toEqual(
      expect.arrayContaining(["name", "alias"]),
    );
  });
});
