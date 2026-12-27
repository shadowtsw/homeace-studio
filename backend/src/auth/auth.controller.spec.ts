import { Logger, NotFoundException, UnauthorizedException } from "@nestjs/common";
import type { Request, Response } from "express";

import type { AuthConfig } from "./auth-config";
import { loginCookieName } from "./auth-cookies";
import { AuthController } from "./auth.controller";
import { LOGIN_PROBLEM } from "./auth.constants";
import type { AuthService } from "./auth.service";
import { OWN_ADDRESS_REFUSAL } from "./own-address-guard";
import type { AuthSession } from "./session-store";

const CONFIG: AuthConfig = {
  clientId: "https://home.example.org/homeace/",
  redirectUri: "https://home.example.org/homeace/api/auth/callback",
  haPublicUrl: "https://ha.example.org",
  haUrl: "http://ha:8123",
  isSecure: true,
};
const SESSION = { id: "sid", key: "skey", userId: "u1", userName: "Anna" } as AuthSession;

type FakeResponse = Record<
  "cookie" | "clearCookie" | "redirect" | "setHeader" | "status" | "type" | "send" | "json",
  jest.Mock
>;

function fakeResponse(): FakeResponse {
  const response = {} as FakeResponse;
  for (const name of ["cookie", "clearCookie", "redirect", "setHeader"] as const) {
    response[name] = jest.fn();
  }
  for (const name of ["status", "type", "send", "json"] as const) {
    response[name] = jest.fn(() => response);
  }
  return response;
}

function fakeRequest(cookie = "", headers: Record<string, string> = {}): Request {
  return {
    headers: { cookie, ...headers },
    header: (name: string) => headers[name],
  } as unknown as Request;
}

/** What a browser sends with the POST of HomeAce's own page. */
const OWN_PAGE = { origin: "https://home.example.org" };

/** The login cookie of the start with state "s". */
const LOGIN_COOKIE = loginCookieName("s");

function setUp(auth: Partial<AuthService> = {}, config: AuthConfig | null = CONFIG) {
  const controller = new AuthController(auth as AuthService, config);
  return { controller, response: fakeResponse() };
}

describe("AuthController", () => {
  it("has no login inside HA: every route answers 404", async () => {
    const { controller, response } = setUp({}, null);
    const asResponse = response as unknown as Response;

    expect(() => controller.login(asResponse)).toThrow(NotFoundException);
    expect(() => controller.startLogin(fakeRequest("", OWN_PAGE), asResponse)).toThrow(
      NotFoundException,
    );
    await expect(controller.callback({}, fakeRequest(), asResponse)).rejects.toThrow(
      NotFoundException,
    );
    expect(() => controller.session(fakeRequest(), asResponse)).toThrow(NotFoundException);
    await expect(controller.logout(fakeRequest(), asResponse)).rejects.toThrow(NotFoundException);
  });

  it("starts from its own page: a login cookie (HttpOnly, Secure, lax) and HA's page to go to", () => {
    const startLogin = jest.fn(() => ({
      authorizeUrl: "https://ha.example.org/auth/authorize?x",
      state: "s",
      browserKey: "bk",
    }));
    const { controller, response } = setUp({ startLogin });

    controller.startLogin(fakeRequest("", OWN_PAGE), response as unknown as Response);

    expect(LOGIN_COOKIE).toMatch(/^homeace_login_[A-Za-z0-9_-]{16}$/);
    expect(response.cookie).toHaveBeenCalledWith(
      LOGIN_COOKIE,
      "bk",
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: "lax", path: "/homeace/" }),
    );
    expect(response.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json).toHaveBeenCalledWith({
      message: "OK",
      error: false,
      data: { url: "https://ha.example.org/auth/authorize?x" },
    });
  });

  it("sends the page home with 'busy' while too many logins are open, no cookie", () => {
    const { controller, response } = setUp({ startLogin: () => LOGIN_PROBLEM.busy });

    controller.startLogin(fakeRequest("", OWN_PAGE), response as unknown as Response);

    expect(response.cookie).not.toHaveBeenCalled();
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: { url: `${CONFIG.clientId}?login=busy` } }),
    );
  });

  it.each([
    ["another site", { origin: "https://evil.example" }],
    ["another port of the same host", { origin: "https://home.example.org:8443" }],
    ["no Origin at all (no browser page, Session 263 G2)", {}],
  ])("refuses a start from %s: 403 as for a change, nothing started", (_name, headers) => {
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const startLogin = jest.fn();
    const { controller, response } = setUp({ startLogin });

    controller.startLogin(fakeRequest("", headers), response as unknown as Response);

    expect(startLogin).not.toHaveBeenCalled();
    expect(response.cookie).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(403);
    expect(response.send).toHaveBeenCalledWith(OWN_ADDRESS_REFUSAL.origin);
    jest.restoreAllMocks();
  });

  it("says once in the log that a start came without Origin (a proxy may drop it)", () => {
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const { controller } = setUp({ startLogin: jest.fn() });

    controller.startLogin(fakeRequest(), fakeResponse() as unknown as Response);
    controller.startLogin(fakeRequest(), fakeResponse() as unknown as Response);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("pass the Origin header on");
    warn.mockRestore();
  });

  it("starts nothing for a link, a bookmark or another page's image: home, no cookie (G2)", () => {
    const startLogin = jest.fn();
    const { controller, response } = setUp({ startLogin });

    // Over http under a LAN IP the browser sends neither Origin nor Sec-Fetch-Site with a GET
    controller.login(response as unknown as Response);

    expect(startLogin).not.toHaveBeenCalled();
    expect(response.cookie).not.toHaveBeenCalled();
    expect(response.redirect).toHaveBeenCalledWith(302, CONFIG.clientId);
  });

  it("sets the session cookie strict and goes home to HomeAce's own address only", async () => {
    const finishLogin = jest.fn().mockResolvedValue(SESSION);
    const { controller, response } = setUp({ finishLogin });

    await controller.callback(
      { code: "c", state: "s" },
      fakeRequest(`${LOGIN_COOKIE}=bk`),
      response as unknown as Response,
    );

    expect(finishLogin).toHaveBeenCalledWith({
      code: "c",
      state: "s",
      browserKey: "bk",
      previousSessionId: null,
    });
    expect(response.cookie).toHaveBeenCalledWith(
      "homeace_session",
      "sid",
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: "strict" }),
    );
    expect(response.clearCookie).toHaveBeenCalledWith(LOGIN_COOKIE, expect.anything());
    expect(response.redirect).toHaveBeenCalledWith(302, CONFIG.clientId);
  });

  it("names the problem on HomeAce's address and sets no session", async () => {
    const finishLogin = jest.fn().mockResolvedValue(LOGIN_PROBLEM.notAdmin);
    const { controller, response } = setUp({ finishLogin });

    await controller.callback(
      { code: "c", state: "s" },
      fakeRequest(`${LOGIN_COOKIE}=bk`),
      response as unknown as Response,
    );

    expect(response.cookie).not.toHaveBeenCalled();
    expect(response.redirect).toHaveBeenCalledWith(302, `${CONFIG.clientId}?login=not-admin`);
  });

  it("reads and clears only the cookie of its own start: another tab's stays (D10)", async () => {
    const finishLogin = jest.fn().mockResolvedValue(SESSION);
    const { controller, response } = setUp({ finishLogin });
    const otherTab = loginCookieName("t");

    await controller.callback(
      { code: "c", state: "s" },
      fakeRequest(`${otherTab}=bk2; ${LOGIN_COOKIE}=bk`),
      response as unknown as Response,
    );

    expect(finishLogin).toHaveBeenCalledWith(expect.objectContaining({ browserKey: "bk" }));
    expect(response.clearCookie).toHaveBeenCalledTimes(1);
    expect(response.clearCookie).toHaveBeenCalledWith(LOGIN_COOKIE, expect.anything());
  });

  it("hands on the session cookie the browser still has, so it ends (Session 260 F6)", async () => {
    const finishLogin = jest.fn().mockResolvedValue(SESSION);
    const { controller, response } = setUp({ finishLogin });

    await controller.callback(
      { code: "c", state: "s" },
      fakeRequest(`homeace_session=old; ${LOGIN_COOKIE}=bk`),
      response as unknown as Response,
    );

    expect(finishLogin).toHaveBeenCalledWith(expect.objectContaining({ previousSessionId: "old" }));
  });

  it("does not even ask the service with only another start's cookie", async () => {
    const finishLogin = jest.fn();
    const { controller, response } = setUp({ finishLogin });

    await controller.callback(
      { code: "c", state: "s" },
      fakeRequest(`${loginCookieName("t")}=bk`),
      response as unknown as Response,
    );

    expect(finishLogin).not.toHaveBeenCalled();
    expect(response.redirect).toHaveBeenCalledWith(302, `${CONFIG.clientId}?login=expired`);
  });

  it("does not even ask the service without the login cookie", async () => {
    const finishLogin = jest.fn();
    const { controller, response } = setUp({ finishLogin });

    await controller.callback(
      { code: "c", state: "s" },
      fakeRequest(),
      response as unknown as Response,
    );

    expect(finishLogin).not.toHaveBeenCalled();
    expect(response.redirect).toHaveBeenCalledWith(302, `${CONFIG.clientId}?login=expired`);
  });

  it("gives the page its key half by cookie, never cached, without HA's tokens", () => {
    const sessionByCookie = jest.fn(() => ({ ...SESSION, refreshToken: "secret-refresh" }));
    const { controller, response } = setUp({ sessionByCookie });

    const view = controller.session(
      fakeRequest("homeace_session=sid"),
      response as unknown as Response,
    );

    expect(view).toEqual({ userId: "u1", userName: "Anna", key: "skey" });
    expect(response.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
  });

  it("answers 401 for the session without a cookie", () => {
    const { controller, response } = setUp({ sessionByCookie: jest.fn(() => null) });

    expect(() => controller.session(fakeRequest(), response as unknown as Response)).toThrow(
      UnauthorizedException,
    );
  });

  it("logs out with both halves and clears the cookie", async () => {
    const logout = jest.fn().mockResolvedValue(true);
    const { controller, response } = setUp({ logout });

    await controller.logout(
      fakeRequest("homeace_session=sid", { "x-homeace-session": "skey" }),
      response as unknown as Response,
    );

    expect(logout).toHaveBeenCalledWith({ id: "sid", key: "skey" });
    expect(response.clearCookie).toHaveBeenCalledWith("homeace_session", expect.anything());
  });

  it("refuses a logout the service does not accept", async () => {
    const { controller, response } = setUp({ logout: jest.fn().mockResolvedValue(false) });

    await expect(controller.logout(fakeRequest(), response as unknown as Response)).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
