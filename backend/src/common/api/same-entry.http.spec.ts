import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  type INestApplication,
} from "@nestjs/common";
import { APP_FILTER, APP_INTERCEPTOR } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import type { Server } from "node:http";
import request from "supertest";

import { HaCommandError } from "src/ha/ha-command.error";
import { HaConnectionService } from "src/ha/ha-connection.service";
import { HaUnreachableError } from "src/ha/ha-unreachable.error";
import { MESSAGE_ID } from "src/messages/message-ids";
import { ApiExceptionFilter } from "./api-exception.filter";
import { HandedOn } from "./handed-on.decorator";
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

  /** Like `PATCH entries/:entityId`: a name saves, "Deaktivieren" and "Bereich" do not. */
  @Patch(":entityId")
  @SavePlace({ onlyWith: ["name"] })
  change(@Param("entityId") entityId: string): string {
    saved(entityId);
    return "changed";
  }

  @Delete(":entityId")
  @HandedOn({ message: MESSAGE_ID.entryHandedOnDelete })
  remove(@Param("entityId") entityId: string): string {
    saved(entityId);
    return "deleted";
  }

  /** Like "Schalter als …": the entity ID is in the body. */
  @Post("switch-as")
  @SavePlace()
  @HandedOn({ message: MESSAGE_ID.entryHandedOnCreate, idIn: "switchId" })
  create(@Body() body: { switchId: string }): string {
    saved(body.switchId);
    return "created";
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
      message: "ENTRY_HANDED_ON",
      error: true,
      data: { params: { entityId: "light.a" } },
    });
    expect(saved).not.toHaveBeenCalled();
  });

  it("says for each action what did not happen", async () => {
    const things = "/things/light.a";
    const refused = async (sending: request.Test) =>
      ((await sending.set(REGISTRY_ID_HEADER, "two").expect(409)).body as { message: string })
        .message;

    expect(await refused(request(server).delete(things))).toBe("ENTRY_HANDED_ON_DELETE");
    expect(await refused(request(server).patch(things).send({ name: "A" }))).toBe(
      "ENTRY_HANDED_ON",
    );
    expect(await refused(request(server).patch(things).send({ isDisabled: true }))).toBe(
      "ENTRY_HANDED_ON_CHANGE",
    );
    expect(saved).not.toHaveBeenCalled();
  });

  it("finds the entity ID in the body where the route has it there", async () => {
    const create = (registryId: string) =>
      request(server)
        .post("/things/switch-as")
        .set(REGISTRY_ID_HEADER, registryId)
        .send({ switchId: "switch.a" });

    const answer = await create("two");
    expect(answer.status).toBe(409);
    expect(answer.body).toMatchObject({
      message: "ENTRY_HANDED_ON_CREATE",
      data: { params: { entityId: "switch.a" } },
    });
    expect(saved).not.toHaveBeenCalled();

    expect((await create("one")).status).toBe(201);
    expect(saved).toHaveBeenCalledWith("switch.a");
  });

  it("asks HA nothing for a body value that can be no entity ID", async () => {
    for (const switchId of [undefined, 7, { a: 1 }, "no id", `switch.${"a".repeat(300)}`]) {
      await request(server)
        .post("/things/switch-as")
        .set(REGISTRY_ID_HEADER, "two")
        .send({ switchId });
    }
    expect(call).not.toHaveBeenCalled();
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
