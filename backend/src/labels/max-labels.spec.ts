import "reflect-metadata";

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { BadRequestException, ValidationPipe, type Type } from "@nestjs/common";

import { CreateFromBlueprintDto } from "../blueprints/dto/blueprint.dto";
import { VALIDATION_PIPE_OPTIONS } from "../common/pipes/validation-pipe.options";
import { BulkEntitiesDto, UpdateEntityDto } from "../entities/dto/entity.dto";
import { UpdateEntryDto } from "../entries/dto/update-entry.dto";
import { LABEL_LIST_REQUEST_MAX, LABELS_MAX } from "./labels.constants";
import { requireLabelsFit } from "./max-labels";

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
  // Something that exists may hold more than 50 from HA: the request only has a size, the service
  // checks the labels against HA's list (requireLabelsFit)
  it("an automation or script (Einträge): more than 50 reach the service, a huge list does not", async () => {
    expect(await answer(UpdateEntryDto, { labelIds: labels(LABELS_MAX + 10) })).toBeNull();
    expect(await answer(UpdateEntryDto, { labelIds: labels(LABEL_LIST_REQUEST_MAX) })).toBeNull();
    expect(
      await answer(UpdateEntryDto, { labelIds: labels(LABEL_LIST_REQUEST_MAX + 1) }),
    ).toMatchObject({ ...TOO_MANY, fields: [{ field: "labelIds" }] });
  });

  it("an entity: its labels, and those added or taken away for many at once", async () => {
    expect(await answer(UpdateEntityDto, { labelIds: labels(LABELS_MAX + 10) })).toBeNull();
    expect(
      await answer(UpdateEntityDto, { labelIds: labels(LABEL_LIST_REQUEST_MAX + 1) }),
    ).toMatchObject(TOO_MANY);

    for (const field of ["addLabelIds", "removeLabelIds"]) {
      const many = { entityIds: ["light.kitchen"], changes: { [field]: labels(LABELS_MAX + 1) } };
      expect(await answer(BulkEntitiesDto, many)).toBeNull();
      const huge = {
        entityIds: ["light.kitchen"],
        changes: { [field]: labels(LABEL_LIST_REQUEST_MAX + 1) },
      };
      expect(await answer(BulkEntitiesDto, huge)).toMatchObject({
        ...TOO_MANY,
        fields: [{ field: `changes.${field}` }],
      });
    }
  });

  it("a new automation from a blueprint takes 50 and refuses 51", async () => {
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
      expect({ name, hasLimit: decorators.includes("@MaxLabels(") }).toEqual({
        name,
        hasLimit: true,
      });
    }
    expect(dtoFiles.join("\n")).not.toMatch(/LABELS_MAX/);
  });
});

describe("requireLabelsFit: an entry never grows past 50, but one with more from HA can shrink", () => {
  function refusal(next: string[], current: string[]): unknown {
    try {
      requireLabelsFit({ next, current });
      return null;
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      return (error as BadRequestException).getResponse();
    }
  }

  it("60 in HA, one taken away: goes through", () => {
    expect(refusal(labels(59), labels(60))).toBeNull();
  });

  it("60 in HA, one more: refused with its own message", () => {
    expect(refusal(labels(61), labels(60))).toEqual(TOO_MANY);
  });

  it("50 in HA, one more: refused; 49 to 50 goes through", () => {
    expect(refusal(labels(51), labels(50))).toEqual(TOO_MANY);
    expect(refusal(labels(50), labels(49))).toBeNull();
  });

  it("counts different IDs, as HA keeps them", () => {
    expect(refusal([...labels(50), "label_0", "label_1"], labels(50))).toBeNull();
  });
});
