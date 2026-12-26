import "reflect-metadata";

import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { ImportBlueprintDto } from "./import-blueprint.dto";

/** Like the global ValidationPipe: the names of the fields that are refused. */
async function refused(plain: object): Promise<string[]> {
  const errors = await validate(plainToInstance(ImportBlueprintDto, plain), { whitelist: true });
  return errors.map((error) => error.property);
}

const IMPORT = { text: "blueprint: {}", path: "someone/light.yaml" };

describe("ImportBlueprintDto", () => {
  it("takes a plain http(s) link as source", async () => {
    expect(await refused({ ...IMPORT, sourceUrl: "https://example.com/a/light.yaml" })).toEqual([]);
    expect(
      await refused({ ...IMPORT, sourceUrl: "http://homeassistant.local:8123/x.yaml" }),
    ).toEqual([]);
  });

  it("takes query and fragment, which the service cuts, so an older client is not locked out", async () => {
    const link = "https://example.com/a/light.yaml?token=ghp_secret#top";
    expect(await refused({ ...IMPORT, sourceUrl: link })).toEqual([]);
  });

  it("refuses a source with user name or password, which would land in HA's file", async () => {
    const link = "https://user:ghp_secret@raw.githubusercontent.com/a/b/c.yaml?token=abc";
    expect(await refused({ ...IMPORT, sourceUrl: link })).toEqual(["sourceUrl"]);
    expect(await refused({ ...IMPORT, sourceUrl: "https://user@example.com/x.yaml" })).toEqual([
      "sourceUrl",
    ]);
  });

  it("refuses a source with half a character pair, which HA could not write", async () => {
    expect(await refused({ ...IMPORT, sourceUrl: "https://example.com/\ud800.yaml" })).toEqual([
      "sourceUrl",
    ]);
  });
});
