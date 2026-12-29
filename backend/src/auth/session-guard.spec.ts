import type { Logger } from "@nestjs/common";
import type { Request, Response } from "express";

import type { AuthConfig } from "./auth-config";
import { readCookie, sessionCookieName } from "./auth-cookies";
import type { AuthService } from "./auth.service";
import { HaTokenRejectedError } from "../ha/ha-token-gate";
import { HaLoginUnreachableError } from "./repositories/login.repository";
import { loginOf } from "./request-login";
import { createSessionGuard } from "./session-guard";
import type { AuthSession } from "./session-store";

const CONFIG = { clientId: "http://nas:8099/" } as AuthConfig;
const SESSION_COOKIE = sessionCookieName(CONFIG);

const SESSION: AuthSession = {
  id: "sessionid",
  key: "sessionkey",
  userId: "user-admin",
  userName: "Anna",
  refreshToken: "refresh",
  createdAt: 0,
  lastUsedAt: 0,
  checkedAt: 0,
};

function setUp(findSession: AuthService["findSession"] = () => Promise.resolve(SESSION)) {
  // A plain function, not a method: the tests hand it to expect() on its own
  const watchEnd = jest.fn(() => () => undefined);
  const findSessionMock = jest.fn(findSession);
  const recheckDueInMs = jest.fn(() => 300_000);
  const auth = {
    findSession: findSessionMock,
    recheckDueInMs,
    watchEnd,
  } as unknown as AuthService;
  const guard = createSessionGuard({
    auth,
    config: CONFIG,
    logger: { error: jest.fn() } as unknown as Logger,
  });

  const send = async (path: string, headers: Record<string, string> = {}, method = "GET") => {
    const request = {
      path,
      method,
      headers: { ...headers },
      header: (name: string) => headers[name],
    } as unknown as Request;
    const json = jest.fn();
    const status = jest.fn(() => ({ json }));
    let resolveDone: () => void = () => undefined;
    const done = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });
    const next = jest.fn(() => resolveDone());
    json.mockImplementation(() => resolveDone());

    const response = { status, destroyed: false, once: jest.fn() };
    guard(request, response as unknown as Response, next);
    await done;

    return { request, response, next, status, json };
  };

  return { auth, watchEnd, findSession: findSessionMock, send };
}

const BOTH_HALVES = { cookie: `${SESSION_COOKIE}=sessionid`, "x-homeace-session": "sessionkey" };

describe("createSessionGuard", () => {
  it("lets the UI's files and the login routes through without a session", async () => {
    const { send } = setUp();

    expect((await send("/index.html")).next).toHaveBeenCalled();
    expect((await send("/api/auth/login")).next).toHaveBeenCalled();
  });

  it.each([
    ["GET", "/API/entries"],
    ["GET", "/Api/events"],
    ["GET", "/api/AUTH/sessionx"],
    ["GET", "//api/entries"],
    ["GET", "/api/../api/entries"],
    ["GET", "/%2Fapi/entries"],
    ["GET", "/%61pi/entries"],
    ["POST", "/API/entries"],
  ])(
    "refuses %s %s without a session: the path is read as Express routes (Session 260 F1)",
    async (method, path) => {
      const { send } = setUp();
      const { next, status } = await send(path, {}, method);

      expect(next).not.toHaveBeenCalled();
      expect(status).toHaveBeenCalledWith(401);
    },
  );

  it("notes the login beside a request it lets through, for what must end with it", async () => {
    const { send } = setUp();

    expect(loginOf((await send("/api/scenes/x/preview", BOTH_HALVES, "POST")).request)).toEqual({
      sessionId: "sessionid",
      userId: "user-admin",
    });
    expect(loginOf((await send("/index.html", BOTH_HALVES)).request)).toBeUndefined();
  });

  it("lets the login routes through in any spelling the router sends there", async () => {
    const { send } = setUp();

    expect((await send("/API/AUTH/SESSION")).next).toHaveBeenCalled();
    expect((await send("/api/auth/logout/", {}, "POST")).next).toHaveBeenCalled();
  });

  it("ties the live stream to its session, and nothing else", async () => {
    // The stream's 5-minute check must not outlive the test
    jest.useFakeTimers();
    const { watchEnd, send } = setUp();

    await send("/api/entries", BOTH_HALVES);
    expect(watchEnd).not.toHaveBeenCalled();
    const { next, response } = await send("/API/events", BOTH_HALVES);

    expect(next).toHaveBeenCalled();
    expect(watchEnd).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "sessionid" }));
    expect(response.once).toHaveBeenCalledWith("close", expect.any(Function));
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("refuses the API without both halves", async () => {
    const { send } = setUp();
    const cookieOnly = await send("/api/entries", { cookie: `${SESSION_COOKIE}=sessionid` });
    const headerOnly = await send("/api/entries", { "x-homeace-session": "sessionkey" });

    expect(cookieOnly.status).toHaveBeenCalledWith(401);
    expect(headerOnly.status).toHaveBeenCalledWith(401);
    expect(cookieOnly.json).toHaveBeenCalledWith({
      message: "AUTH_REQUIRED",
      error: true,
      data: null,
    });
  });

  it("passes the user on in ingress's headers, replacing any sent from outside", async () => {
    const { send } = setUp();
    const { next, request } = await send("/api/preferences", {
      ...BOTH_HALVES,
      "x-remote-user-id": "someone-else",
      "x-remote-user-name": "intruder",
    });

    expect(next).toHaveBeenCalled();
    expect(request.headers["x-remote-user-id"]).toBe("user-admin");
    expect(request.headers["x-remote-user-display-name"]).toBe("Anna");
    expect(request.headers["x-remote-user-name"]).toBeUndefined();
  });

  it("removes outside user headers on the open routes too", async () => {
    const { send } = setUp();
    const { request } = await send("/api/auth/session", { "x-remote-user-id": "someone-else" });

    expect(request.headers["x-remote-user-id"]).toBeUndefined();
  });

  it("refuses a session the service does not know", async () => {
    const { send } = setUp(() => Promise.resolve(null));

    expect((await send("/api/entries", BOTH_HALVES)).status).toHaveBeenCalledWith(401);
  });

  it("says that HA refused HA_TOKEN when a due recheck may not ask HA", async () => {
    const { send } = setUp(() => Promise.reject(new HaTokenRejectedError()));
    const { status, json, next } = await send("/api/entries", BOTH_HALVES);

    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith({ message: "HA_TOKEN_REFUSED", error: true, data: null });
  });

  it("answers 503 while HA cannot confirm the login: no way in then", async () => {
    const { send } = setUp(() => Promise.reject(new HaLoginUnreachableError("down")));
    const { status, json, next } = await send("/api/entries", BOTH_HALVES);

    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith({ message: "AUTH_HA_UNREACHABLE", error: true, data: null });
  });
});

describe("two HomeAce on one host", () => {
  it("never takes the other one's cookie for its own, and is not disturbed by it", async () => {
    const other = `${sessionCookieName({ clientId: "http://nas:8199/" })}=otherid`;
    const { send, findSession } = setUp();

    expect(
      (await send("/api/entries", { ...BOTH_HALVES, cookie: other })).status,
    ).toHaveBeenCalledWith(401);
    expect(findSession).not.toHaveBeenCalled();

    const both = `${other}; ${BOTH_HALVES.cookie}`;
    expect((await send("/api/entries", { ...BOTH_HALVES, cookie: both })).next).toHaveBeenCalled();
    expect(findSession).toHaveBeenCalledWith({ id: "sessionid", key: "sessionkey" });
  });
});

describe("readCookie", () => {
  const request = (cookie: string) => ({ headers: { cookie } }) as unknown as Request;

  it("reads our cookie among others", () => {
    expect(
      readCookie({ request: request("a=1; homeace_session=abc_-9; b=2"), name: "homeace_session" }),
    ).toBe("abc_-9");
  });

  it("counts a planted second cookie of the same name as none", () => {
    expect(
      readCookie({
        request: request("homeace_session=a; homeace_session=b"),
        name: "homeace_session",
      }),
    ).toBeNull();
  });

  it("refuses values that are not ours", () => {
    expect(
      readCookie({ request: request("homeace_session=a%20b"), name: "homeace_session" }),
    ).toBeNull();
    expect(readCookie({ request: request(""), name: "homeace_session" })).toBeNull();
  });
});
