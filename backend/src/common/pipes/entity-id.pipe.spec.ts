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

describe("every entity ID in a route path", () => {
  // A new route without the pipe would let a strange path reach a service again (BE-20)
  const PARAM = /@Param\(\s*"(entityId|deviceId)"\s*(,\s*([A-Za-z]+)\s*)?\)/g;
  // Device IDs of HA's device registry are no entity IDs; only the scene "device" is an entity
  const ENTITY_DEVICE_ID_FILES = new Set(["scenes/scenes.controller.ts"]);

  const params = controllerFiles(SRC).flatMap((path) => {
    const file = relative(SRC, path).split("\\").join("/");
    const text = readFileSync(path, "utf8");
    return [...text.matchAll(PARAM)]
      .filter((match) => match[1] === "entityId" || ENTITY_DEVICE_ID_FILES.has(file))
      .map((match) => ({ file, name: match[1], pipe: match[3] ?? null }));
  });

  it("finds the routes (the scan itself works)", () => {
    expect(params.length).toBeGreaterThanOrEqual(44);
    expect(params.some((param) => param.file === "scenes/scenes.controller.ts")).toBe(true);
  });

  it("goes through EntityIdPipe", () => {
    expect(params.filter((param) => param.pipe !== "EntityIdPipe")).toEqual([]);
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
