import "reflect-metadata";

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { BadRequestException, ValidationPipe, type Type } from "@nestjs/common";

import { CreateFromBlueprintDto } from "../blueprints/dto/blueprint.dto";
import { VALIDATION_PIPE_OPTIONS } from "../common/pipes/validation-pipe.options";
import { BulkEntitiesDto, UpdateEntityDto } from "../entities/dto/entity.dto";
import { UpdateEntryDto } from "../entries/dto/update-entry.dto";
import { LABELS_MAX } from "./labels.constants";

const pipe = new ValidationPipe(VALIDATION_PIPE_OPTIONS);
const labels = (count: number) => Array.from({ length: count }, (_, index) => `label_${index}`);

/** What the global ValidationPipe answers for this body, or null when it takes it. */
async function answer(metatype: Type<unknown>, body: object): Promise<unknown> {
  try {
    await pipe.transform(body, { type: "body", metatype });
    return null;
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    return (error as BadRequestException).getResponse();
  }
}

const TOO_MANY = { message: "TOO_MANY_LABELS", params: { max: LABELS_MAX } };
const BLUEPRINT_FLOW = { domain: "automation", path: "a/b.yaml", name: "Flur", values: {} };

describe("MaxLabels: more labels than allowed get words of their own", () => {
  it("an automation or script (Einträge) takes 50 labels and refuses 51 with its own message", async () => {
    expect(await answer(UpdateEntryDto, { labelIds: labels(LABELS_MAX) })).toBeNull();
    expect(await answer(UpdateEntryDto, { labelIds: labels(LABELS_MAX + 1) })).toMatchObject({
      ...TOO_MANY,
      fields: [{ field: "labelIds" }],
    });
  });

  it("an entity: its labels, and those added or taken away for many at once", async () => {
    expect(await answer(UpdateEntityDto, { labelIds: labels(LABELS_MAX) })).toBeNull();
    expect(await answer(UpdateEntityDto, { labelIds: labels(LABELS_MAX + 1) })).toMatchObject(
      TOO_MANY,
    );

    for (const field of ["addLabelIds", "removeLabelIds"]) {
      const body = { entityIds: ["light.kitchen"], changes: { [field]: labels(LABELS_MAX + 1) } };
      expect(await answer(BulkEntitiesDto, body)).toMatchObject({
        ...TOO_MANY,
        fields: [{ field: `changes.${field}` }],
      });
    }
  });

  it("a new automation from a blueprint", async () => {
    expect(
      await answer(CreateFromBlueprintDto, { ...BLUEPRINT_FLOW, labelIds: labels(LABELS_MAX) }),
    ).toBeNull();
    expect(
      await answer(CreateFromBlueprintDto, { ...BLUEPRINT_FLOW, labelIds: labels(LABELS_MAX + 1) }),
    ).toMatchObject(TOO_MANY);
  });

  it("other wrong values keep the general message", async () => {
    expect(await answer(UpdateEntryDto, { labelIds: ["../x"] })).toEqual({
      message: "VALIDATION_FAILED",
      fields: [{ field: "labelIds", message: "MATCHES" }],
    });
  });

  it("every list of label IDs in a request has the limit (guard)", () => {
    // Every `…labelIds` property of a DTO, with the decorators right above it
    const root = join(__dirname, "..");
    const dtoFiles = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".dto.ts"))
      .map((file) => readFileSync(join(root, file), "utf8"));
    const lists = dtoFiles.flatMap((source) =>
      [...source.matchAll(/((?:\s*@\w+\([^\n]*\)\n)+)\s*(\w*labelIds)\??!?:/gi)].map(
        ([, decorators, name]) => ({ name, decorators }),
      ),
    );

    expect(lists.length).toBeGreaterThanOrEqual(5);
    for (const { name, decorators } of lists) {
      expect({ name, hasLimit: decorators.includes("@MaxLabels()") }).toEqual({
        name,
        hasLimit: true,
      });
    }
    expect(dtoFiles.join("\n")).not.toMatch(/LABELS_MAX/);
  });
});
