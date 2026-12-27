import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";

import { apiError, type ApiResponse } from "../common/api/api-response";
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
import { OWN_ADDRESS_REFUSAL } from "./own-address-guard";
import { isOwnLoginStart } from "./own-login-start";

/** What the page gets about its session: who, and the key half it sends in a header. */
export type SessionView = { userId: string; userName: string; key: string };
/** Where the page sends the browser after a login start. */
export type LoginStartView = { url: string };

const NO_STORE = "no-store";

/** HomeAce's own address, with the reason when the login did not work. */
function homeAddress({
  config,
  problem,
}: {
  config: AuthConfig;
  problem: LoginProblem | null;
}): string {
  const target = new URL(config.clientId);
  if (problem) target.searchParams.set(LOGIN_PROBLEM_PARAM, problem);

  return target.href;
}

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

  private readonly logger = new Logger(AuthController.name);
  private hasLoggedMissingOrigin = false;

  /**
   * Starts a login and tells the page where to send the browser: HA's login page, or HomeAce's own
   * address with `?login=busy`. A POST from HomeAce's own page only (Origin, Session 263 G2), so
   * another page cannot use up the limit for everybody; refused like a change from another page.
   */
  @Post(AUTH_PATH.login)
  startLogin(@Req() request: Request, @Res() response: Response): void {
    const config = this.requireConfig();
    response.setHeader("Cache-Control", NO_STORE);
    const origin = headerText(request.headers.origin);
    if (!isOwnLoginStart({ origin, ownUrl: config.clientId })) {
      // A foreign Origin is refused (and logged) by own-address-guard.ts already
      if (origin === undefined) this.logMissingOriginOnce();
      response.status(HttpStatus.FORBIDDEN).type("text/plain").send(OWN_ADDRESS_REFUSAL.origin);
      return;
    }

    const started = this.auth.startLogin();
    let url = homeAddress({ config, problem: LOGIN_PROBLEM.busy });
    if (started !== LOGIN_PROBLEM.busy) {
      setLoginCookie({ response, config, state: started.state, browserKey: started.browserKey });
      url = started.authorizeUrl;
    }
    const answer: ApiResponse<LoginStartView> = {
      message: MESSAGE_ID.ok,
      error: false,
      data: { url },
    };
    response.status(HttpStatus.OK).json(answer);
  }

  /**
   * A link, a bookmark or another page's image (over http without Origin or Sec-Fetch-Site,
   * Session 263 G2): goes home without starting anything. The page's button uses the POST above.
   */
  @Get(AUTH_PATH.login)
  login(@Res() response: Response): void {
    const config = this.requireConfig();
    this.backHome({ response, config, problem: null });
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
    response.redirect(HttpStatus.FOUND, homeAddress({ config, problem }));
  }

  /** A proxy that drops Origin would lock everybody out: the log says so, once. */
  private logMissingOriginOnce(): void {
    if (this.hasLoggedMissingOrigin) return;
    this.hasLoggedMissingOrigin = true;
    this.logger.warn(
      "Refused a login start without an Origin header (logged once): browsers always send one " +
        "with it; behind a reverse proxy, pass the Origin header on",
    );
  }

  private requireConfig(): AuthConfig {
    if (!this.config) throw new NotFoundException();

    return this.config;
  }
}
