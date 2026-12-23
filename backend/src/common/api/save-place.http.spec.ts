import { Controller, Get, Post, type INestApplication } from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import type { Server } from "node:http";
import request from "supertest";

import { HaUnreachableError } from "src/ha/ha-unreachable.error";
import { ApiExceptionFilter } from "./api-exception.filter";
import { ResponseEnvelopeInterceptor } from "./response-envelope.interceptor";
import { SavePlace } from "./save-place.decorator";
import { SavePlaceInterceptor } from "./save-place.interceptor";

const gone = (): never => {
  throw new HaUnreachableError("Home Assistant disconnected");
};

@Controller("things")
class ThingsController {
  @Post("save")
  @SavePlace()
  save(): Promise<never> {
    return Promise.reject(new HaUnreachableError("Home Assistant disconnected"));
  }

  @Post("run")
  run(): never {
    return gone();
  }

  @Get()
  list(): never {
    return gone();
  }
}

/** The two global pieces as the app wires them (app.module.ts), over real HTTP. */
describe("Home Assistant drops away: the text by route (Session 146 point 4)", () => {
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ThingsController],
      providers: [
        { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
        { provide: APP_INTERCEPTOR, useClass: SavePlaceInterceptor },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useLogger(false);
    await app.init();
    server = app.getHttpServer() as Server;
  });

  afterAll(() => app.close());

  it("a save place says to save again", async () => {
    const answer = await request(server).post("/things/save");

    expect(answer.status).toBe(503);
    expect(answer.body).toEqual({ message: "HA_UNREACHABLE_SAVING", error: true, data: null });
  });

  it("an action that is no saving says to try again", async () => {
    const answer = await request(server).post("/things/run");

    expect(answer.status).toBe(503);
    expect(answer.body).toEqual({ message: "HA_UNREACHABLE", error: true, data: null });
  });

  it("reading says to try again", async () => {
    const answer = await request(server).get("/things");

    expect(answer.status).toBe(503);
    expect(answer.body).toEqual({ message: "HA_UNREACHABLE", error: true, data: null });
  });
});
