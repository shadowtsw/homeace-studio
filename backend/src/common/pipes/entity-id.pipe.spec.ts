import { BadRequestException, type INestApplication } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { DependenciesController } from "../../dependencies/dependencies.controller";
import { DependenciesService } from "../../dependencies/dependencies.service";
import { MESSAGE_ID } from "../../messages/message-ids";
import { ApiExceptionFilter } from "../api/api-exception.filter";
import { ResponseEnvelopeInterceptor } from "../api/response-envelope.interceptor";
import { EntityIdPipe } from "./entity-id.pipe";

const SRC = join(__dirname, "..", "..");

/** Every controller file below src/, found anew on each run. */
function controllerFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return controllerFiles(path);
    return entry.name.endsWith(".controller.ts") ? [path] : [];
  });
}

/** The error the pipe throws for a value, or null when it lets the value through. */
function refusal(value: unknown): BadRequestException | null {
  try {
    new EntityIdPipe().transform(value);
    return null;
  } catch (error) {
    return error as BadRequestException;
  }
}

describe("EntityIdPipe", () => {
  it("lets every ID through that HA can have", () => {
    for (const id of ["light.kitchen", "sensor.1st_floor", "3d_printer.nozzle", "scene.abend"]) {
      expect(new EntityIdPipe().transform(id)).toBe(id);
    }
  });

  it("refuses anything else with a readable 400 that repeats no value", () => {
    for (const value of ["light_x", "light.x/../../etc", "Light.x", "light.x y", "a".repeat(300)]) {
      const error = refusal(value);
      expect(error).toBeInstanceOf(BadRequestException);
      expect(error?.getResponse()).toEqual({ message: MESSAGE_ID.entityIdMalformed });
    }
  });
});

/**
 * Path parameters that name an entity, besides every `entityId`: they go through EntityIdPipe.
 * The scene "device" is an entity; device IDs of HA's device registry are not.
 */
const ENTITY_PARAMS = new Set(["scenes/scenes.controller.ts deviceId"]);

/**
 * Every other path parameter, by file, with what keeps a strange value away instead of the pipe.
 * A new one fails the guard until it is listed here or goes through EntityIdPipe (BE-20, S255).
 */
const OTHER_PARAMS: Record<string, string> = {
  "ai/ai.controller.ts planId": "looked up among the stored plans",
  "areas/areas.controller.ts areaId": "looked up in HA's area list (requireArea)",
  "battery/battery.controller.ts deviceId": "looked up among the battery devices (requireDevice)",
  "labels/labels.controller.ts labelId": "looked up in HA's label list (requireLabel)",
  "preferences/preferences.controller.ts name": "isPreferenceName",
  "themes/themes.controller.ts id": "looked up among the user's own themes",
  "versions/versions.controller.ts kind": "isVersionKind",
  "versions/versions.controller.ts key": "looked up in the trash",
  "versions/versions.controller.ts versionId": "looked up among the entity's versions",
};

type ParamUse = { file: string; name: string | null; pipes: string[] };

/** The text inside the parentheses that open at `start`, nested ones included. */
function insideParentheses(text: string, start: number): string {
  let depth = 0;
  for (let index = start; index < text.length; index++) {
    if (text[index] === "(") depth++;
    if (text[index] === ")") depth--;
    if (depth === 0) return text.slice(start + 1, index);
  }
  return text.slice(start + 1);
}

/** Splits arguments at the commas that are not inside parentheses. */
function topLevelArguments(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of text) {
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else current += char;
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter((part) => part !== "");
}

/** Every `@Param(…)` of a controller: its name (null when it reads all at once) and its pipes. */
function paramUses({ file, text }: { file: string; text: string }): ParamUse[] {
  return [...text.matchAll(/@Param\s*\(/g)].map((match) => {
    const [first, ...rest] = topLevelArguments(
      insideParentheses(text, (match.index ?? 0) + match[0].length - 1),
    );
    const name = first?.match(/^["'`]([^"'`]*)["'`]$/)?.[1] ?? null;
    const pipes = (name === null ? [first ?? "", ...rest] : rest)
      .filter((pipe) => pipe !== "")
      .map((pipe) => pipe.replace(/^new\s+/, "").replace(/\(\s*\)$/, ""));
    return { file, name, pipes };
  });
}

/** Every `:name` in the paths of the controller and its routes. */
function routeParams(text: string): string[] {
  const paths = [...text.matchAll(/@(?:Controller|Get|Post|Put|Patch|Delete|All)\(\s*"([^"]*)"/g)];
  return paths.flatMap(([, path]) => [...(path ?? "").matchAll(/:(\w+)/g)].map(([, name]) => name));
}

/** What is wrong with the path parameters of one controller file; empty when nothing is. */
function problemsIn({ file, text }: { file: string; text: string }): string[] {
  const isEntity = (name: string) => name === "entityId" || ENTITY_PARAMS.has(`${file} ${name}`);
  const isListed = (name: string) => `${file} ${name}` in OTHER_PARAMS;
  const fromParams = paramUses({ file, text }).flatMap(({ name, pipes }) => {
    if (name === null) return [`${file}: @Param() without a name reads every path parameter`];
    if (isEntity(name)) {
      return pipes.includes("EntityIdPipe") ? [] : [`${file}: ${name} without EntityIdPipe`];
    }
    return isListed(name) ? [] : [`${file}: ${name} is neither an entity ID nor listed`];
  });
  const fromPaths = routeParams(text)
    .filter((name) => !isEntity(name) && !isListed(name))
    .map((name) => `${file}: route parameter :${name} is neither an entity ID nor listed`);

  return [...new Set([...fromParams, ...fromPaths])];
}

describe("every path parameter of a route (guard)", () => {
  // A new route without the pipe would let a strange path reach a service again (BE-20)
  const files = controllerFiles(SRC).map((path) => ({
    file: relative(SRC, path).split("\\").join("/"),
    text: readFileSync(path, "utf8"),
  }));
  const uses = files.flatMap(paramUses);

  it("finds the routes (the scan itself works)", () => {
    const entityUses = uses.filter(({ name }) => name === "entityId");
    expect(entityUses.length).toBeGreaterThanOrEqual(44);
    expect(uses.some(({ file, name }) => ENTITY_PARAMS.has(`${file} ${name}`))).toBe(true);
  });

  it("an entity ID goes through EntityIdPipe, every other parameter is listed with its guard", () => {
    expect(files.flatMap(problemsIn)).toEqual([]);
  });

  it("lists no parameter that no route has any more", () => {
    const used = new Set(uses.map(({ file, name }) => `${file} ${name}`));
    expect(Object.keys(OTHER_PARAMS).filter((key) => !used.has(key))).toEqual([]);
  });

  describe("counter-check: it turns red where it should", () => {
    const FILE = "entries/entries.controller.ts";
    const problems = (text: string) => problemsIn({ file: FILE, text });

    it("a route without the pipe", () => {
      expect(problems(`@Get(":entityId") one(@Param("entityId") id: string) {}`)).toEqual([
        `${FILE}: entityId without EntityIdPipe`,
      ]);
    });

    it("another pipe in place of it", () => {
      expect(problems(`one(@Param("entityId", ParseUUIDPipe) id: string) {}`)).toHaveLength(1);
    });

    it("an ID under another name, with or without the pipe", () => {
      expect(problems(`one(@Param("sceneId") id: string) {}`)).toEqual([
        `${FILE}: sceneId is neither an entity ID nor listed`,
      ]);
      expect(problems(`@Get(":flowId") one(@Param("id") id: string) {}`)).toEqual([
        `${FILE}: id is neither an entity ID nor listed`,
        `${FILE}: route parameter :flowId is neither an entity ID nor listed`,
      ]);
    });

    it("all path parameters at once", () => {
      expect(problems(`one(@Param() params: Record<string, string>) {}`)).toHaveLength(1);
      expect(problems(`one(@Param(EntityIdPipe) params: Record<string, string>) {}`)).toHaveLength(
        1,
      );
    });

    it("takes the pipe as a class, as an instance, among several and over several lines", () => {
      expect(problems(`one(@Param("entityId", EntityIdPipe) id: string) {}`)).toEqual([]);
      expect(problems(`one(@Param("entityId", new EntityIdPipe()) id: string) {}`)).toEqual([]);
      expect(problems(`one(@Param("entityId", Trim, EntityIdPipe) id: string) {}`)).toEqual([]);
      expect(
        problems(`one(\n  @Param(\n    "entityId",\n    EntityIdPipe,\n  )\n  id: string) {}`),
      ).toEqual([]);
    });
  });
});

describe("a route with the pipe, through Nest", () => {
  const forEntity = jest.fn((entityId: string) =>
    Promise.resolve({ entityId, uses: [], usedBy: [] }),
  );
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [DependenciesController],
      providers: [
        { provide: DependenciesService, useValue: { forEntity } },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
        { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.setGlobalPrefix("api");
    await app.listen(0, "127.0.0.1");
    base = `${await app.getUrl()}/api/dependencies`;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => forEntity.mockClear());

  it("answers 400 ENTITY_ID_MALFORMED in the envelope and never calls the service", async () => {
    for (const id of ["light_x", "Light.x", "light.x%2F..%2Fy", `light.${"a".repeat(250)}`]) {
      const response = await fetch(`${base}/${id}`);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        message: MESSAGE_ID.entityIdMalformed,
        error: true,
        data: null,
      });
    }
    expect(forEntity).not.toHaveBeenCalled();
  });

  it("passes a real ID on unchanged", async () => {
    const response = await fetch(`${base}/sensor.1st_floor`);

    expect(response.status).toBe(200);
    expect(forEntity).toHaveBeenCalledWith("sensor.1st_floor");
  });
});
