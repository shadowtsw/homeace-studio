import { Logger, NotFoundException, UnauthorizedException } from "@nestjs/common";
import type { Request, Response } from "express";

import type { AuthConfig } from "./auth-config";
import { sessionCookieName, loginCookieName } from "./auth-cookies";
import { AuthController } from "./auth.controller";
import { LOGIN_PROBLEM } from "./auth.constants";
import type { AuthService } from "./auth.service";
import { OWN_ADDRESS_REFUSAL } from "./own-address-guard";
import type { AuthSession } from "./session-store";
import type { SceneTrialsService } from "../scenes/trials/scene-trials.service";
import type { EndLoginOptions } from "../scenes/trials/trial-list";

const CONFIG: AuthConfig = {
  clientId: "https://home.example.org/homeace/",
  redirectUri: "https://home.example.org/homeace/api/auth/callback",
  haPublicUrl: "https://ha.example.org",
  haUrl: "http://ha:8123",
  isSecure: true,
};
const SESSION_COOKIE = sessionCookieName(CONFIG);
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
  const endLogin = jest.fn<Promise<boolean>, [EndLoginOptions]>().mockResolvedValue(true);
  const trials = { endLogin } as unknown as SceneTrialsService;
  const controller = new AuthController(auth as AuthService, config, trials);
  return { controller, response: fakeResponse(), endLogin };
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
    expect(() => controller.redeemCode({ code: "c" }, fakeRequest(), asResponse)).toThrow(
      NotFoundException,
    );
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

  it("sets the session cookie strict and goes home with a one-time code, never the key", async () => {
    const finishLogin = jest.fn().mockResolvedValue(SESSION);
    const createLoginCode = jest.fn(() => "once");
    const { controller, response } = setUp({ finishLogin, createLoginCode });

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
      SESSION_COOKIE,
      "sid",
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: "strict" }),
    );
    expect(response.clearCookie).toHaveBeenCalledWith(LOGIN_COOKIE, expect.anything());
    expect(createLoginCode).toHaveBeenCalledWith(SESSION);
    // Behind the "#": no server and no proxy log gets to see it
    expect(response.redirect).toHaveBeenCalledWith(302, `${CONFIG.clientId}#login-code=once`);
    expect(response.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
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
    const { controller, response } = setUp({ finishLogin, createLoginCode: () => "once" });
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
    const { controller, response } = setUp({ finishLogin, createLoginCode: () => "once" });

    await controller.callback(
      { code: "c", state: "s" },
      fakeRequest(`${SESSION_COOKIE}=old; ${LOGIN_COOKIE}=bk`),
      response as unknown as Response,
    );

    expect(finishLogin).toHaveBeenCalledWith(expect.objectContaining({ previousSessionId: "old" }));
  });

  it("does not even ask the service with only another start's cookie", async () => {
    const finishLogin = jest.fn();
    const { controller, response } = setUp({
      finishLogin,
      refuseReturn: () => LOGIN_PROBLEM.expired,
    });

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
    const { controller, response } = setUp({
      finishLogin,
      refuseReturn: () => LOGIN_PROBLEM.expired,
    });

    await controller.callback(
      { code: "c", state: "s" },
      fakeRequest(),
      response as unknown as Response,
    );

    expect(finishLogin).not.toHaveBeenCalled();
    expect(response.redirect).toHaveBeenCalledWith(302, `${CONFIG.clientId}?login=expired`);
  });

  it("exchanges code and cookie for the key half, never cached, without HA's tokens", () => {
    const redeemLoginCode = jest.fn(() => ({ ...SESSION, refreshToken: "secret-refresh" }));
    const { controller, response } = setUp({ redeemLoginCode });

    controller.redeemCode(
      { code: "once" },
      fakeRequest(`${SESSION_COOKIE}=sid`, OWN_PAGE),
      response as unknown as Response,
    );

    expect(redeemLoginCode).toHaveBeenCalledWith({ id: "sid", code: "once" });
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json).toHaveBeenCalledWith({
      message: "OK",
      error: false,
      data: { userId: "u1", userName: "Anna", key: "skey" },
    });
    expect(response.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
  });

  it("answers 401 to a code the service refuses, also without any cookie", () => {
    const redeemLoginCode = jest.fn(() => null);
    const { controller, response } = setUp({ redeemLoginCode });

    expect(() =>
      controller.redeemCode(
        { code: "once" },
        fakeRequest("", OWN_PAGE),
        response as unknown as Response,
      ),
    ).toThrow(UnauthorizedException);
    expect(redeemLoginCode).toHaveBeenCalledWith({ id: "", code: "once" });
    expect(response.json).not.toHaveBeenCalled();
  });

  it.each([
    ["another port of the same host", { origin: "https://home.example.org:8443" }],
    ["no Origin at all", {}],
  ])("exchanges nothing for %s: 403, the code stays unused", (_name, headers) => {
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const redeemLoginCode = jest.fn();
    const { controller, response } = setUp({ redeemLoginCode });

    controller.redeemCode(
      { code: "once" },
      fakeRequest(`${SESSION_COOKIE}=sid`, headers),
      response as unknown as Response,
    );

    expect(redeemLoginCode).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(403);
    expect(response.send).toHaveBeenCalledWith(OWN_ADDRESS_REFUSAL.origin);
    jest.restoreAllMocks();
  });

  it("says who is logged in with both halves, and never gives the key out", () => {
    const sessionByHalves = jest.fn(() => SESSION);
    const { controller, response } = setUp({ sessionByHalves });

    const view = controller.session(
      fakeRequest(`${SESSION_COOKIE}=sid`, { "x-homeace-session": "skey" }),
      response as unknown as Response,
    );

    expect(sessionByHalves).toHaveBeenCalledWith({ id: "sid", key: "skey" });
    expect(view).toEqual({ userId: "u1", userName: "Anna" });
    expect(response.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
  });

  it.each([
    ["no cookie", "", {}, null, "AUTH_REQUIRED"],
    ["a dead cookie", `${SESSION_COOKIE}=old`, {}, null, "AUTH_REQUIRED"],
    [
      "a wrong key",
      `${SESSION_COOKIE}=sid`,
      { "x-homeace-session": "x" },
      SESSION,
      "AUTH_REQUIRED",
    ],
    ["a living cookie alone", `${SESSION_COOKIE}=sid`, {}, SESSION, "AUTH_KEY_MISSING"],
  ])("refuses the session for %s, without any key", (_name, cookie, headers, living, message) => {
    const { controller, response } = setUp({
      sessionByHalves: () => null,
      sessionByCookie: () => living,
    });

    let refusal: unknown;
    try {
      controller.session(fakeRequest(cookie, headers), response as unknown as Response);
    } catch (error) {
      refusal = error;
    }

    expect(refusal).toBeInstanceOf(UnauthorizedException);
    const body = (refusal as UnauthorizedException).getResponse();
    expect(body).toEqual(expect.objectContaining({ message }));
    expect(JSON.stringify(body)).not.toContain(SESSION.key);
  });

  it.each([true, false])(
    "logs out with both halves, clears the cookie and says whether scenes went back: %s",
    async (areScenesBack) => {
      const logout = jest.fn().mockResolvedValue(true);
      const { controller, response, endLogin } = setUp({
        logout,
        sessionByHalves: () => SESSION,
        sessionByCookie: (id) => (id === "other" ? SESSION : null),
      });
      endLogin.mockResolvedValue(areScenesBack);

      const answer = await controller.logout(
        fakeRequest(`${SESSION_COOKIE}=sid`, { "x-homeace-session": "skey" }),
        response as unknown as Response,
      );

      expect(answer).toEqual({ areScenesBack });
      expect(logout).toHaveBeenCalledWith({ id: "sid", key: "skey" });
      expect(response.clearCookie).toHaveBeenCalledWith(SESSION_COOKIE, expect.anything());
      const { login, isAlive } = endLogin.mock.calls[0][0];
      expect(login).toEqual({ sessionId: "sid", userId: "u1" });
      expect([isAlive("other"), isAlive("sid")]).toEqual([true, false]);
    },
  );

  it("refuses a logout the service does not accept", async () => {
    const { controller, response, endLogin } = setUp({ sessionByHalves: () => null });

    await expect(controller.logout(fakeRequest(), response as unknown as Response)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(endLogin).not.toHaveBeenCalled();
  });
});
