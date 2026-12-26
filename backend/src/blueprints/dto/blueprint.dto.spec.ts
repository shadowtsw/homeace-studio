import "reflect-metadata";

import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { CreateFromBlueprintDto } from "./blueprint.dto";
import { ImportBlueprintDto } from "./import-blueprint.dto";

/** Like the global ValidationPipe: the names of the fields that are refused. */
async function refused(
  plain: object,
  dto: new () => object = ImportBlueprintDto,
): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, plain), { whitelist: true });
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

describe("CreateFromBlueprintDto: area and labels like PATCH /api/entries/:entityId", () => {
  const FLOW = { domain: "automation", path: "homeace/light.yaml", name: "Flur", values: {} };
  const refusedFlow = (plain: object) => refused({ ...FLOW, ...plain }, CreateFromBlueprintDto);

  it("takes IDs HA has: words, old hex IDs and ULIDs, no area, no labels", async () => {
    expect(
      await refusedFlow({ areaId: "wohnzimmer_2", labelIds: ["licht", "01JF8Z3Q9K"] }),
    ).toEqual([]);
    expect(await refusedFlow({ areaId: null, labelIds: [] })).toEqual([]);
    expect(await refusedFlow({})).toEqual([]);
  });

  it("refuses label IDs HA could not have, which would land in its registry unchecked", async () => {
    expect(await refusedFlow({ labelIds: ["../x"] })).toEqual(["labelIds"]);
    expect(await refusedFlow({ labelIds: ["licht", "Küche Ä"] })).toEqual(["labelIds"]);
    expect(await refusedFlow({ labelIds: ["x".repeat(129)] })).toEqual(["labelIds"]);
    expect(await refusedFlow({ labelIds: [42] })).toEqual(["labelIds"]);
  });

  it("refuses an area ID HA could not have", async () => {
    expect(await refusedFlow({ areaId: "../x" })).toEqual(["areaId"]);
    expect(await refusedFlow({ areaId: "küche" })).toEqual(["areaId"]);
    expect(await refusedFlow({ areaId: "" })).toEqual(["areaId"]);
  });
});
