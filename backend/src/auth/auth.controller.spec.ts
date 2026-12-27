import { NotFoundException, UnauthorizedException } from "@nestjs/common";
import type { Request, Response } from "express";

import type { AuthConfig } from "./auth-config";
import { loginCookieName } from "./auth-cookies";
import { AuthController } from "./auth.controller";
import { LOGIN_PROBLEM } from "./auth.constants";
import type { AuthService } from "./auth.service";
import type { AuthSession } from "./session-store";

const CONFIG: AuthConfig = {
  clientId: "https://home.example.org/homeace/",
  redirectUri: "https://home.example.org/homeace/api/auth/callback",
  haPublicUrl: "https://ha.example.org",
  haUrl: "http://ha:8123",
  isSecure: true,
};
const SESSION = { id: "sid", key: "skey", userId: "u1", userName: "Anna" } as AuthSession;

function fakeResponse() {
  return {
    cookie: jest.fn(),
    clearCookie: jest.fn(),
    redirect: jest.fn(),
    setHeader: jest.fn(),
  };
}

function fakeRequest(cookie = "", headers: Record<string, string> = {}): Request {
  return {
    headers: { cookie, ...headers },
    header: (name: string) => headers[name],
  } as unknown as Request;
}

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

    expect(() => controller.login(fakeRequest(), asResponse)).toThrow(NotFoundException);
    await expect(controller.callback({}, fakeRequest(), asResponse)).rejects.toThrow(
      NotFoundException,
    );
    expect(() => controller.session(fakeRequest(), asResponse)).toThrow(NotFoundException);
    await expect(controller.logout(fakeRequest(), asResponse)).rejects.toThrow(NotFoundException);
  });

  it("sends the browser to HA with a login cookie: HttpOnly, Secure, lax, below HomeAce's path", () => {
    const startLogin = jest.fn(() => ({
      authorizeUrl: "https://ha.example.org/auth/authorize?x",
      state: "s",
      browserKey: "bk",
    }));
    const { controller, response } = setUp({ startLogin });
    const ownButton = { "sec-fetch-site": "same-origin", "sec-fetch-mode": "navigate" };

    controller.login(fakeRequest("", ownButton), response as unknown as Response);

    expect(LOGIN_COOKIE).toMatch(/^homeace_login_[A-Za-z0-9_-]{16}$/);
    expect(response.cookie).toHaveBeenCalledWith(
      LOGIN_COOKIE,
      "bk",
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: "lax", path: "/homeace/" }),
    );
    expect(response.redirect).toHaveBeenCalledWith(302, "https://ha.example.org/auth/authorize?x");
  });

  it("starts nothing for another page's image or link: home, no cookie (Session 260 F3)", () => {
    const startLogin = jest.fn();
    const { controller, response } = setUp({ startLogin });
    const image = { "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors" };

    controller.login(fakeRequest("", image), response as unknown as Response);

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
