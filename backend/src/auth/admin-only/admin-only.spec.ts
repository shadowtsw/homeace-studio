import { Controller, Get, Sse, type INestApplication, type MessageEvent } from "@nestjs/common";
import type { Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { request as httpRequest, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { finalize, interval, map, type Observable } from "rxjs";

import type { AdminVerdict } from "./admin-check.service";
import { createAdminOnly } from "./admin-only";

const HOME_DATA = "home data";
const TICK_MS = 20;
const USER_ID = "0123456789abcdef0123456789abcdef";
const AS_USER = { "X-Remote-User-Id": USER_ID };

let tornDown: () => void = () => undefined;

@Controller()
class HomeController {
  @Get("entries")
  list(): string {
    return HOME_DATA;
  }

  @Sse("events")
  events(): Observable<MessageEvent> {
    return interval(TICK_MS).pipe(
      map((): MessageEvent => ({ data: "tick" })),
      finalize(() => tornDown()),
    );
  }
}

/** The guard in front of Nest's real routing, over real HTTP: headers and paths go out as written. */
describe("createAdminOnly", () => {
  let app: INestApplication;
  let port = 0;
  let dueInMs = 60_000;
  const check = jest.fn<Promise<AdminVerdict>, [string]>();
  const warn = jest.fn();

  const open = (path: string, headers: Record<string, string | string[]>) =>
    new Promise<IncomingMessage>((resolve, reject) => {
      httpRequest({ host: "127.0.0.1", port, path, headers }, resolve).on("error", reject).end();
    });

  async function send(path: string, headers: Record<string, string | string[]> = {}) {
    const response = await open(path, headers);
    let body = "";
    for await (const part of response) body += String(part);
    return { status: response.statusCode, body };
  }

  beforeEach(async () => {
    check.mockReset().mockResolvedValue("admin");
    warn.mockReset();
    dueInMs = 60_000;
    const built = await Test.createTestingModule({ controllers: [HomeController] }).compile();
    app = built.createNestApplication({ logger: false });
    const logger = { warn } as unknown as Logger;
    app.use(createAdminOnly({ check, dueInMs: () => dueInMs }, logger));
    app.setGlobalPrefix("api");
    await app.listen(0, "127.0.0.1");
    port = ((app.getHttpServer() as Server).address() as AddressInfo).port;
  });
  afterEach(() => app.close());

  it("lets an administrator in", async () => {
    await expect(send("/api/entries", AS_USER)).resolves.toEqual({ status: 200, body: HOME_DATA });
    expect(check).toHaveBeenCalledWith(USER_ID);
  });

  it("answers everybody else 403 with its own reason", async () => {
    check.mockResolvedValue("notAdmin");

    const { status, body } = await send("/api/entries", AS_USER);

    expect(status).toBe(403);
    expect(JSON.parse(body)).toEqual({ message: "ADMIN_ONLY", error: true, data: null });
  });

  it("answers 503 with its own reason while HA does not say who is one", async () => {
    check.mockResolvedValue("unknown");

    const { status, body } = await send("/api/entries", AS_USER);

    expect(status).toBe(503);
    expect(JSON.parse(body)).toEqual({ message: "ADMIN_CHECK_WAITING", error: true, data: null });
    expect(warn).not.toHaveBeenCalled();
  });

  it("stays closed when the check itself fails", async () => {
    check.mockRejectedValue(new Error("unexpected"));

    await expect(send("/api/entries", AS_USER)).resolves.toMatchObject({ status: 503 });
  });

  it.each([
    ["without a user", {}],
    ["with two users", { "X-Remote-User-Id": [USER_ID, USER_ID] }],
    ["with an empty user", { "X-Remote-User-Id": "" }],
    ["with the header in another spelling", { "x-remote-user-id": USER_ID }],
  ])("refuses a request %s and asks HA nothing", async (_name, headers) => {
    await expect(send("/api/entries", headers)).resolves.toMatchObject({ status: 403 });
    expect(check).not.toHaveBeenCalled();
  });

  it.each(["/API/entries", "/api/Entries/", "/api/events", "/api/nothing", "//api/entries"])(
    "asks for the right at %s too",
    async (path) => {
      check.mockResolvedValue("notAdmin");

      await expect(send(path, AS_USER)).resolves.toMatchObject({ status: 403 });
    },
  );

  it("leaves the UI's files open: the page has to say why it does not open", async () => {
    // No file behind it here, so Nest's own 404 shows the request got through
    await expect(send("/assets/index.js")).resolves.toMatchObject({ status: 404 });
    expect(check).not.toHaveBeenCalled();
  });

  it("logs a refused user once, with the shortened ID only", async () => {
    check.mockResolvedValue("notAdmin");

    await send("/api/entries", AS_USER);
    await send("/api/entries", AS_USER);
    await send("/api/entries");
    await send("/api/entries");

    expect(warn).toHaveBeenCalledTimes(2);
    const lines = JSON.stringify(warn.mock.calls);
    expect(lines).toContain("01234567…");
    expect(lines).not.toContain(USER_ID);
  });

  it("names at most 20 refused users in the log", async () => {
    check.mockResolvedValue("notAdmin");

    for (let index = 10; index < 35; index++) {
      await send("/api/entries", { "X-Remote-User-Id": `${index}-user` });
    }

    expect(warn).toHaveBeenCalledTimes(20);
  });

  it("ends an open live stream when the right is gone", async () => {
    const isTornDown = new Promise<void>((resolve) => (tornDown = resolve));
    dueInMs = 0;
    const response = await open("/api/events", AS_USER);
    expect(response.statusCode).toBe(200);
    const isEnded = new Promise((resolve) => response.on("close", resolve).on("error", resolve));
    response.resume();

    check.mockResolvedValue("notAdmin");

    await isEnded;
    await isTornDown;
    await expect(send("/api/events", AS_USER)).resolves.toMatchObject({ status: 403 });
  });
});
