import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";

import { apiError } from "../common/api/api-response";
import { headerText } from "../ha/local-only";
import { MESSAGE_ID } from "../messages/message-ids";
import type { AuthConfig } from "./auth-config";
import {
  clearCookie,
  loginCookieName,
  readCookie,
  setLoginCookie,
  setSessionCookie,
} from "./auth-cookies";
import {
  AUTH_CONFIG,
  AUTH_PATH,
  AUTH_ROUTE,
  LOGIN_PROBLEM,
  LOGIN_PROBLEM_PARAM,
  SESSION_COOKIE,
  SESSION_KEY_HEADER,
  type LoginProblem,
} from "./auth.constants";
import { AuthService } from "./auth.service";
import { LoginCallbackQuery } from "./dto/login-callback.query";
import { isOwnLoginStart } from "./own-login-start";

/** What the page gets about its session: who, and the key half it sends in a header. */
export type SessionView = { userId: string; userName: string; key: string };

const NO_STORE = "no-store";

/**
 * Login with Home Assistant (HomeAce in its own container). Every route answers 404 without
 * HOMEACE_URL, so the app inside HA has no login routes at all.
 */
@Controller(AUTH_ROUTE)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig | null,
  ) {}

  /**
   * Sends the browser to HA's login page. A start that another page loads (an image, a frame) goes
   * home without starting anything, so it cannot use up the limit for everybody (Session 260 F3).
   */
  @Get(AUTH_PATH.login)
  login(@Req() request: Request, @Res() response: Response): void {
    const config = this.requireConfig();
    const isOwn = isOwnLoginStart({
      fetchSite: headerText(request.headers["sec-fetch-site"]),
      fetchMode: headerText(request.headers["sec-fetch-mode"]),
    });
    if (!isOwn) {
      this.backHome({ response, config, problem: null });
      return;
    }

    const started = this.auth.startLogin();
    if (started === LOGIN_PROBLEM.busy) {
      this.backHome({ response, config, problem: started });
      return;
    }

    setLoginCookie({ response, config, state: started.state, browserKey: started.browserKey });
    response.redirect(HttpStatus.FOUND, started.authorizeUrl);
  }

  /**
   * HA sends the browser back here; it always ends on HomeAce's own address, nowhere else. Only the
   * cookie of this start is read and cleared: another tab's login stays open (D10).
   */
  @Get(AUTH_PATH.callback)
  async callback(
    @Query() query: LoginCallbackQuery,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const config = this.requireConfig();
    const { code, state } = query;
    const cookieName = state ? loginCookieName(state) : null;
    const browserKey = cookieName ? readCookie({ request, name: cookieName }) : null;
    if (cookieName) clearCookie({ response, config, name: cookieName });

    const result =
      code && state && browserKey
        ? await this.auth.finishLogin({
            code,
            state,
            browserKey,
            previousSessionId: readCookie({ request, name: SESSION_COOKIE }),
          })
        : LOGIN_PROBLEM.expired;
    if (typeof result === "string") {
      this.backHome({ response, config, problem: result });
      return;
    }

    setSessionCookie({ response, config, sessionId: result.id });
    this.backHome({ response, config, problem: null });
  }

  /** Who is logged in, with the key half; by cookie alone, so the page can start. */
  @Get(AUTH_PATH.session)
  session(@Req() request: Request, @Res({ passthrough: true }) response: Response): SessionView {
    this.requireConfig();
    response.setHeader("Cache-Control", NO_STORE);
    const id = readCookie({ request, name: SESSION_COOKIE });
    const session = id ? this.auth.sessionByCookie(id) : null;
    if (!session) throw new UnauthorizedException(apiError({ message: MESSAGE_ID.authRequired }));

    return { userId: session.userId, userName: session.userName, key: session.key };
  }

  /** Ends the session here and its login at HA; needs both halves like every change. */
  @Post(AUTH_PATH.logout)
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<null> {
    const config = this.requireConfig();
    const id = readCookie({ request, name: SESSION_COOKIE }) ?? "";
    const key = request.header(SESSION_KEY_HEADER) ?? "";
    const isLoggedOut = await this.auth.logout({ id, key });
    if (!isLoggedOut)
      throw new UnauthorizedException(apiError({ message: MESSAGE_ID.authRequired }));

    clearCookie({ response, config, name: SESSION_COOKIE });

    return null;
  }

  /** HomeAce's own address, with the reason when the login did not work. */
  private backHome({
    response,
    config,
    problem,
  }: {
    response: Response;
    config: AuthConfig;
    problem: LoginProblem | null;
  }): void {
    const target = new URL(config.clientId);
    if (problem) target.searchParams.set(LOGIN_PROBLEM_PARAM, problem);
    response.redirect(HttpStatus.FOUND, target.href);
  }

  private requireConfig(): AuthConfig {
    if (!this.config) throw new NotFoundException();

    return this.config;
  }
}
