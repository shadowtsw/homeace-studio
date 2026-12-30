import "reflect-metadata";

import { BadRequestException, ValidationPipe } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { CreateAreaDto } from "../../areas/dto/create-area.dto";
import { UpdateAreaDto } from "../../areas/dto/update-area.dto";
import { BatteryNotifyDto } from "../../battery/dto/battery.dto";
import { CreateFromBlueprintDto } from "../../blueprints/dto/blueprint.dto";
import { CleanupChangeDto } from "../../categories/cleanup/cleanup.dto";
import { CreateFolderDto } from "../../categories/dto/create-folder.dto";
import { MoveEntitiesDto } from "../../categories/dto/move-entities.dto";
import { MoveEntityDto } from "../../categories/dto/move-entity.dto";
import { RenameCategoryDto } from "../../categories/dto/rename-category.dto";
import { DuplicateEntryDto } from "../../duplicate/dto/duplicate-entry.dto";
import { CreateFlowDto } from "../../editor/dto/create-flow.dto";
import { UpdateEntityDto } from "../../entities/dto/entity.dto";
import { SortingMoveDto } from "../../entity-sorting/dto/sorting-moves.dto";
import { MoveEntryDto } from "../../entries/dto/move-entry.dto";
import { UpdateEntryDto } from "../../entries/dto/update-entry.dto";
import { CreateHelperDto } from "../../helpers/dto/create-helper.dto";
import { CreateGroupDto } from "../../helpers/dto/group.dto";
import { CreateSwitchAsDto } from "../../helpers/dto/switch-as.dto";
import { CreateTemplateDto } from "../../helpers/dto/template.dto";
import { CreateLabelDto } from "../../labels/dto/create-label.dto";
import { UpdateLabelDto } from "../../labels/dto/update-label.dto";
import { CreateSceneDto } from "../../scenes/dto/create-scene.dto";
import { requireNewNamesPlain } from "./is-plain-name";
import { VALIDATION_PIPE_OPTIONS } from "./validation-pipe.options";

const TAB = String.fromCharCode(9);
const LINE_BREAK = String.fromCharCode(10);
const HALF_PAIR = String.fromCharCode(0xd83d);

type DtoClass = new () => object;

/** Every way a name or folder path goes into HA's files or registry, with the field it comes in. */
const NAME_WAYS: { dto: DtoClass; field: string }[] = [
  { dto: CreateFlowDto, field: "name" },
  { dto: CreateFlowDto, field: "categoryPath" },
  { dto: DuplicateEntryDto, field: "name" },
  { dto: CreateSceneDto, field: "name" },
  { dto: CreateSceneDto, field: "categoryPath" },
  { dto: CreateFromBlueprintDto, field: "name" },
  { dto: CreateFromBlueprintDto, field: "categoryPath" },
  { dto: BatteryNotifyDto, field: "name" },
  { dto: BatteryNotifyDto, field: "categoryPath" },
  { dto: CreateHelperDto, field: "name" },
  { dto: CreateHelperDto, field: "categoryPath" },
  { dto: CreateGroupDto, field: "name" },
  { dto: CreateGroupDto, field: "categoryPath" },
  { dto: CreateTemplateDto, field: "name" },
  { dto: CreateTemplateDto, field: "categoryPath" },
  { dto: CreateSwitchAsDto, field: "categoryPath" },
  { dto: CreateAreaDto, field: "name" },
  { dto: UpdateAreaDto, field: "name" },
  { dto: CreateLabelDto, field: "name" },
  { dto: UpdateLabelDto, field: "name" },
  { dto: UpdateEntityDto, field: "name" },
  { dto: UpdateEntryDto, field: "name" },
  { dto: CreateFolderDto, field: "path" },
  { dto: RenameCategoryDto, field: "to" },
  { dto: CleanupChangeDto, field: "to" },
  { dto: MoveEntitiesDto, field: "categoryPath" },
  { dto: MoveEntityDto, field: "categoryPath" },
  { dto: MoveEntryDto, field: "categoryPath" },
  { dto: SortingMoveDto, field: "categoryPath" },
];

/** The constraints that refused this field, whatever else of the body is missing. */
async function constraintsOf({
  dto,
  field,
  value,
}: {
  dto: DtoClass;
  field: string;
  value: unknown;
}): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, { [field]: value }), { whitelist: true });
  return Object.keys(errors.find((error) => error.property === field)?.constraints ?? {});
}

describe("IsPlainName: one rule for every name HomeAce writes into HA", () => {
  it.each(NAME_WAYS.map((way) => [way.dto.name, way.field, way] as const))(
    "%s.%s refuses a tab, a line break and half a character pair, takes a plain name",
    async (_dtoName, _field, { dto, field }) => {
      for (const bad of [`Flur${TAB}aus`, `Flur${LINE_BREAK}aus`, `Flur ${HALF_PAIR}`]) {
        expect(await constraintsOf({ dto, field, value: bad })).toContain("isPlainName");
      }
      expect(await constraintsOf({ dto, field, value: "Büro – Licht" })).not.toContain(
        "isPlainName",
      );
    },
  );

  it("answers with ENTRY_NAME_CHARACTERS, also for a folder path", async () => {
    const pipe = new ValidationPipe(VALIDATION_PIPE_OPTIONS);
    const answer = async (metatype: DtoClass, body: object): Promise<unknown> => {
      try {
        await pipe.transform(body, { type: "body", metatype });
        return null;
      } catch (error) {
        expect(error).toBeInstanceOf(BadRequestException);
        return (error as BadRequestException).getResponse();
      }
    };

    expect(
      await answer(CreateFlowDto, { kind: "automation", name: `Flur${TAB}aus` }),
    ).toMatchObject({ message: "ENTRY_NAME_CHARACTERS" });
    expect(await answer(CreateFolderDto, { path: `Haus/A${TAB}B` })).toMatchObject({
      message: "ENTRY_NAME_CHARACTERS",
    });
    expect(await answer(CreateFolderDto, { path: "Haus/Terrasse" })).toBeNull();

    // Something goes into a folder HA has with a tab: the words name the folder
    const folderWords = { message: "ENTRY_FOLDER_CHARACTERS", params: { name: "Flur oben" } };
    for (const body of [
      { categoryPath: `Flur${TAB}oben` },
      { categoryPath: `Flur${TAB}oben/Bad` },
    ]) {
      expect(await answer(MoveEntryDto, body)).toMatchObject(folderWords);
    }
    expect(await answer(CreateFolderDto, { path: `Flur${TAB}oben/Bad` })).toMatchObject(
      folderWords,
    );
  });

  it("lets aliases through the request: the service checks only new ones against HA", async () => {
    for (const dto of [UpdateEntryDto, UpdateEntityDto]) {
      expect(
        await constraintsOf({ dto, field: "aliases", value: ["Flur", `Flur${TAB}aus`] }),
      ).toEqual([]);
    }
  });

  it("leaves null for no folder, and an old folder's name to rename or clean up from", async () => {
    expect(await constraintsOf({ dto: MoveEntryDto, field: "categoryPath", value: null })).toEqual(
      [],
    );
    for (const dto of [RenameCategoryDto, CleanupChangeDto]) {
      expect(await constraintsOf({ dto, field: "from", value: `A${TAB}B` })).not.toContain(
        "isPlainName",
      );
    }
  });
});

/** What a refusal answers; null when nothing is refused. */
function answerOf(run: () => void): unknown {
  try {
    run();
    return null;
  } catch (error) {
    return (error as BadRequestException).getResponse();
  }
}

describe("requireNewNamesPlain: aliases HA has stay, new ones need a plain name", () => {
  const refused = { message: "ENTRY_NAME_CHARACTERS" };

  it("keeps an alias HA has with a tab, also trimmed, and skips HA's null", () => {
    const current = [null, `Flur${TAB}aus`, `Bad ${TAB}`];

    expect(() =>
      requireNewNamesPlain({ next: [`Flur${TAB}aus`, "Bad", "Licht"], current }),
    ).not.toThrow();
  });

  it("refuses a new alias with a tab, a line break or half a pair", () => {
    for (const bad of [`Neu${TAB}x`, `Neu${LINE_BREAK}x`, `Neu${HALF_PAIR}`]) {
      expect(
        answerOf(() => requireNewNamesPlain({ next: ["Flur", bad], current: ["Flur"] })),
      ).toMatchObject(refused);
    }
    expect(() => requireNewNamesPlain({ next: [`A${TAB}B`], current: undefined })).toThrow(
      BadRequestException,
    );
  });
});

const SRC = join(__dirname, "..", "..");

/** Every DTO file below src/, found anew on each run. */
function dtoFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return dtoFiles(path);
    return entry.name.endsWith(".dto.ts") ? [path] : [];
  });
}

/**
 * Name fields that never reach HA's files or registry as a new name, with why. A new one is red
 * until it carries @IsPlainName() or is named here.
 */
const NOT_WRITTEN: Record<string, string> = {
  "blueprints/dto/blueprint.dto.ts:path": "a blueprint file, its own path rules (WRITABLE_PATH)",
  "blueprints/dto/import-blueprint.dto.ts:path": "a blueprint file, its own path rules",
  "categories/cleanup/cleanup.dto.ts:from": "an old name to find, never written",
  "categories/dto/rename-category.dto.ts:from": "an old name to find, never written",
  "categories/dto/set-folder-color.dto.ts:path": "a folder's colour, kept in HomeAce's storage",
  "categories/dto/set-folder-order.dto.ts:parent": "folder order, kept in HomeAce's storage",
  "entity-sorting/dto/sorting-memory.dto.ts:target":
    "sorting memory, kept in HomeAce's storage; a move to it comes as SortingMoveDto",
  "entity-sorting/dto/sorting-memory.dto.ts:paths": "sorting memory, kept in HomeAce's storage",
  "entity-sorting/dto/sorting-memory.dto.ts:areaParent":
    "sorting memory, kept in HomeAce's storage",
  "entries/dto/align-names.dto.ts:name": "compared with HA's name only, never written",
  "entries/dto/align-names.dto.ts:alias": "compared with the file's name only, never written",
  "entries/dto/update-entry.dto.ts:aliases":
    "aliases HA has stay allowed; the service checks new ones (requireNewNamesPlain)",
  "entities/dto/entity.dto.ts:aliases":
    "aliases HA has stay allowed; the service checks new ones (requireNewNamesPlain)",
  "versions/dto/name-version.dto.ts:name": "a version's name, kept in HomeAce's own storage",
};

describe("IsPlainName guard: every name and folder path field of a DTO", () => {
  /** Fields that may hold a name or folder path for HA (0.18.0: also title, label, to, path …). */
  const NAME_FIELDS = [
    ["name", "categoryPath", "aliases", "alias", "title", "label", "newName"],
    ["to", "from", "path", "paths", "parent", "target", "areaParent"],
  ].flat();
  const FIELD = new RegExp(`^\\s+(${NAME_FIELDS.join("|")})[?!]:`);

  it("carries the rule or is named as never written", () => {
    const missing: string[] = [];

    for (const path of dtoFiles(SRC)) {
      const lines = readFileSync(path, "utf8").split("\n");
      lines.forEach((line, index) => {
        const field = FIELD.exec(line)?.[1];
        if (!field) return;

        const key = `${relative(SRC, path).split(sep).join("/")}:${field}`;
        let above = index - 1;
        let hasRule = false;
        while (above >= 0 && lines[above].trim().startsWith("@")) {
          if (lines[above].includes("@IsPlainName(")) hasRule = true;
          above--;
        }
        if (!hasRule && !(key in NOT_WRITTEN)) missing.push(key);
      });
    }

    expect(missing).toEqual([]);
  });
});
