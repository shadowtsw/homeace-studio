import {
  Controller,
  Get,
  Post,
  Sse,
  type INestApplication,
  type MessageEvent,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { finalize, interval, map, type Observable } from "rxjs";

import type { AuthConfig } from "./auth-config";
import { sessionCookieName } from "./auth-cookies";
import type { AuthService } from "./auth.service";
import type { SessionEndHandler } from "./session-ends";
import { createSessionGuard } from "./session-guard";
import type { AuthSession } from "./session-store";

const SESSION = { id: "sid", key: "skey", userId: "u1", userName: "Anna" } as AuthSession;
const CONFIG = { clientId: "http://nas:8099/" } as AuthConfig;
const BOTH_HALVES = {
  cookie: `${sessionCookieName(CONFIG)}=sid`,
  "x-homeace-session": "skey",
};
const HOME_DATA = "home data";

@Controller("entries")
class EntriesController {
  @Get()
  list(): string {
    return HOME_DATA;
  }

  @Post()
  create(): string {
    return HOME_DATA;
  }
}

@Controller("auth")
class OpenAuthController {
  @Get("session")
  session(): string {
    return "open";
  }
}

const TICK_MS = 20;
let streamEnded: SessionEndHandler = () => undefined;
let isStreamTornDown = false;

@Controller()
class LiveStreamController {
  @Sse("events")
  events(): Observable<MessageEvent> {
    isStreamTornDown = false;
    return interval(TICK_MS).pipe(
      map((): MessageEvent => ({ data: "tick" })),
      finalize(() => (isStreamTornDown = true)),
    );
  }
}

/**
 * The session guard in front of Nest's real routing, over real HTTP (Session 260 F1): Express
 * routes "/API/entries" to the handler of "/api/entries", so the guard must refuse it too. The
 * requests go out byte for byte as written (node:http, not a client that tidies the path).
 */
describe("session guard in front of Express' routing", () => {
  let app: INestApplication;
  let port = 0;

  const send = (path: string, headers: Record<string, string> = {}, method = "GET") =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const call = httpRequest({ host: "127.0.0.1", port, path, method, headers }, (response) => {
        let body = "";
        response.on("data", (part: Buffer) => (body += part.toString()));
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
      });
      call.on("error", reject);
      call.end();
    });

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [EntriesController, OpenAuthController, LiveStreamController],
    }).compile();
    app = module.createNestApplication();
    app.useLogger(false);
    const auth = {
      findSession: ({ id, key }: { id: string; key: string }) =>
        Promise.resolve(id === SESSION.id && key === SESSION.key ? SESSION : null),
      // The stream's own check is not due during the test (its timer does not keep Node alive)
      recheckDueInMs: () => 5 * 60_000,
      watchEnd: ({ onEnd }: { onEnd: SessionEndHandler }) => {
        streamEnded = onEnd;
        return () => undefined;
      },
    } as unknown as AuthService;
    app.use(createSessionGuard({ auth, config: CONFIG }));
    app.setGlobalPrefix("api");
    await app.listen(0, "127.0.0.1");
    port = ((app.getHttpServer() as Server).address() as AddressInfo).port;
  });

  afterAll(() => app.close());

  it("the router really sends other spellings to the handler (with a session)", async () => {
    expect(await send("/API/entries", BOTH_HALVES)).toEqual({ status: 200, body: HOME_DATA });
    expect((await send("/Api/Entries/", BOTH_HALVES)).status).toBe(200);
  });

  it.each([
    ["GET", "/api/entries"],
    ["GET", "/API/entries"],
    ["GET", "/Api/entries/"],
    ["GET", "//api/entries"],
    ["GET", "/api//entries"],
    ["GET", "/api/../api/entries"],
    ["GET", "/%2Fapi/entries"],
    ["GET", "/%61pi/entries"],
    ["GET", "/api;x/entries"],
    ["POST", "/API/entries"],
  ])("%s %s without a session: 401 or 404, never the data", async (method, path) => {
    const answer = await send(path, {}, method);

    expect([401, 404]).toContain(answer.status);
    expect(answer.body).not.toContain(HOME_DATA);
  });

  it("a live stream ends when its session ends, and its teardown runs (Session 260 F2)", async () => {
    // Resolves only when the connection closes: without the fix the test runs into its time limit
    await new Promise<void>((resolve) => {
      const call = httpRequest(
        { host: "127.0.0.1", port, path: "/API/events", headers: BOTH_HALVES },
        (response) => {
          response.once("data", () => streamEnded());
          response.on("close", () => resolve());
        },
      );
      call.on("error", () => resolve());
      call.end();
    });

    // The server notices the closed socket on its own turn; waited for, not timed
    while (!isStreamTornDown) await new Promise((resolve) => setImmediate(resolve));
    expect(isStreamTornDown).toBe(true);
  });

  it("the login routes stay open in the spellings the router sends there", async () => {
    expect(await send("/API/AUTH/SESSION")).toEqual({ status: 200, body: "open" });
  });
});
