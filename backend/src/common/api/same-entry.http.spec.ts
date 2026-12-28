import { Controller, Get, Param, Put, type INestApplication } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import type { Server } from "node:http";
import request from "supertest";

import { HaCommandError } from "src/ha/ha-command.error";
import { HaConnectionService } from "src/ha/ha-connection.service";
import { HaUnreachableError } from "src/ha/ha-unreachable.error";
import { ApiExceptionFilter } from "./api-exception.filter";
import { ResponseEnvelopeInterceptor } from "./response-envelope.interceptor";
import { REGISTRY_ID_HEADER, SameEntryInterceptor } from "./same-entry.interceptor";
import { SavePlace } from "./save-place.decorator";
import { SavePlaceInterceptor } from "./save-place.interceptor";

const saved = jest.fn<void, [string]>();
const call = jest.fn<Promise<{ id: string }>, [unknown]>();

@Controller("things")
class ThingsController {
  @Put(":entityId")
  @SavePlace()
  save(@Param("entityId") entityId: string): string {
    saved(entityId);
    return "saved";
  }

  @Get()
  list(): string {
    return "list";
  }
}

/** The entity ID was handed on in HA while the page heard nothing (Fund 132), over real HTTP. */
describe("SameEntryInterceptor: is it still the entry the page edited?", () => {
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ThingsController],
      providers: [
        { provide: HaConnectionService, useValue: { call } },
        { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
        { provide: APP_INTERCEPTOR, useClass: SavePlaceInterceptor },
        { provide: APP_INTERCEPTOR, useClass: SameEntryInterceptor },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useLogger(false);
    await app.init();
    server = app.getHttpServer() as Server;
  });

  afterAll(() => app.close());

  beforeEach(() => {
    saved.mockReset();
    call.mockReset();
    call.mockResolvedValue({ id: "one" });
  });

  const save = (registryId?: string) => {
    const sending = request(server).put("/things/light.a");
    return registryId === undefined ? sending : sending.set(REGISTRY_ID_HEADER, registryId);
  };

  it("saves the same entry", async () => {
    expect((await save("one")).status).toBe(200);
    expect(saved).toHaveBeenCalledWith("light.a");
  });

  it("saves nothing when another entry has the entity ID now", async () => {
    const answer = await save("two");

    expect(answer.status).toBe(409);
    expect(answer.body).toEqual({
      message: "FLOW_CHANGED_IN_HA",
      error: true,
      data: { params: { entityId: "light.a" } },
    });
    expect(saved).not.toHaveBeenCalled();
  });

  it("asks nothing without the header, and nothing for a route about no single entry", async () => {
    expect((await save()).status).toBe(200);
    await request(server).get("/things").set(REGISTRY_ID_HEADER, "two").expect(200);

    expect(call).not.toHaveBeenCalled();
  });

  it("nobody has the entity ID: the route says what it says about gone entries", async () => {
    call.mockRejectedValue(new HaCommandError("not_found", "Entity not found"));

    expect((await save("one")).status).toBe(200);
  });

  it("Home Assistant is away: nothing is saved, and it says to save again", async () => {
    call.mockRejectedValue(new HaUnreachableError("Home Assistant disconnected"));
    const answer = await save("one");

    expect(answer.status).toBe(503);
    expect(answer.body).toMatchObject({ message: "HA_UNREACHABLE_SAVING" });
    expect(saved).not.toHaveBeenCalled();
  });
});
