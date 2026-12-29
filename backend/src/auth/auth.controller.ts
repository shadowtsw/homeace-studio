import {
  Body,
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
import { SceneTrialsService } from "../scenes/trials/scene-trials.service";
import type { AuthConfig } from "./auth-config";
import {
  clearCookie,
  loginCookieName,
  readCookie,
  sessionCookieName,
  setLoginCookie,
  setSessionCookie,
} from "./auth-cookies";
import {
  AUTH_CONFIG,
  AUTH_PATH,
  AUTH_ROUTE,
  LOGIN_CODE_PARAM,
  LOGIN_PROBLEM,
  LOGIN_PROBLEM_PARAM,
  SESSION_KEY_HEADER,
  type LoginProblem,
} from "./auth.constants";
import { AuthService } from "./auth.service";
import { LoginCallbackQuery } from "./dto/login-callback.query";
import { RedeemLoginCodeDto } from "./dto/redeem-login-code.dto";
import { OWN_ADDRESS_REFUSAL } from "./own-address-guard";
import { isFromOwnPage } from "./own-page";

/** Who is logged in. */
export type SessionView = { userId: string; userName: string };
/** Once per login: who, and the key half the page keeps and sends in a header. */
export type NewSessionView = SessionView & { key: string };
/** Where the page sends the browser after a login start. */
export type LoginStartView = { url: string };
/** `false`: HA did not answer, so devices of a scene trial may still be switched. */
export type LogoutView = { areScenesBack: boolean };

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
    private readonly sceneTrials: SceneTrialsService,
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
    if (!this.isOwnPage({ request, response, config })) return;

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
    response.setHeader("Cache-Control", NO_STORE);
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
            previousSessionId: readCookie({ request, name: sessionCookieName(config) }),
          })
        : this.auth.refuseReturn();
    if (typeof result === "string") {
      this.backHome({ response, config, problem: result });
      return;
    }

    setSessionCookie({ response, config, sessionId: result.id });
    const loginCode = this.auth.createLoginCode(result);
    this.backHome({ response, config, problem: null, loginCode });
  }

  /**
   * Exchanges the one-time code from HomeAce's address, with the cookie of its session, for the key
   * half (owner 27.12.2026). The only way the key ever leaves the backend, once per login, and only
   * to HomeAce's own page.
   */
  @Post(AUTH_PATH.session)
  redeemCode(
    @Body() { code }: RedeemLoginCodeDto,
    @Req() request: Request,
    @Res() response: Response,
  ): void {
    const config = this.requireConfig();
    if (!this.isOwnPage({ request, response, config })) return;

    const id = readCookie({ request, name: sessionCookieName(config) }) ?? "";
    const session = this.auth.redeemLoginCode({ id, code });
    if (!session) throw new UnauthorizedException(apiError({ message: MESSAGE_ID.authRequired }));

    const { userId, userName, key } = session;
    const answer: ApiResponse<NewSessionView> = {
      message: MESSAGE_ID.ok,
      error: false,
      data: { userId, userName, key },
    };
    response.status(HttpStatus.OK).json(answer);
  }

  /**
   * Who is logged in; needs both halves and never gives the key out. A living session asked for
   * without any key gets a message of its own: this browser did not keep its half, and the page
   * can say so.
   */
  @Get(AUTH_PATH.session)
  session(@Req() request: Request, @Res({ passthrough: true }) response: Response): SessionView {
    const config = this.requireConfig();
    response.setHeader("Cache-Control", NO_STORE);
    const id = readCookie({ request, name: sessionCookieName(config) }) ?? "";
    const key = request.header(SESSION_KEY_HEADER) ?? "";
    const session = this.auth.sessionByHalves({ id, key });
    if (!session) {
      const isKeyMissing = key === "" && this.auth.sessionByCookie(id) !== null;
      const message = isKeyMissing ? MESSAGE_ID.authKeyMissing : MESSAGE_ID.authRequired;
      throw new UnauthorizedException(apiError({ message }));
    }

    return { userId: session.userId, userName: session.userName };
  }

  /**
   * Ends the session here and its login at HA; needs both halves like every change. Before that the
   * backend itself puts back the scene trials of this login, whichever tab they run in: the page may
   * be gone by now. The session counts until then, so no tab says "Anmeldung abgelaufen" meanwhile.
   */
  @Post(AUTH_PATH.logout)
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LogoutView> {
    const config = this.requireConfig();
    const id = readCookie({ request, name: sessionCookieName(config) }) ?? "";
    const key = request.header(SESSION_KEY_HEADER) ?? "";
    const session = this.auth.sessionByHalves({ id, key });
    if (!session) throw new UnauthorizedException(apiError({ message: MESSAGE_ID.authRequired }));

    const areScenesBack = await this.sceneTrials.endLogin({
      login: { sessionId: session.id, userId: session.userId },
      isAlive: (sessionId) => this.auth.sessionByCookie(sessionId) !== null,
    });
    await this.auth.logout({ id, key });
    clearCookie({ response, config, name: sessionCookieName(config) });

    return { areScenesBack };
  }

  /** HomeAce's own address, with the reason when the login did not work, the code when it did. */
  private backHome({
    response,
    config,
    problem,
    loginCode,
  }: {
    response: Response;
    config: AuthConfig;
    problem: LoginProblem | null;
    loginCode?: string;
  }): void {
    const home = homeAddress({ config, problem });
    const fragment = loginCode ? `#${LOGIN_CODE_PARAM}=${loginCode}` : "";
    response.redirect(HttpStatus.FOUND, `${home}${fragment}`);
  }

  /** Only HomeAce's own page starts logins and exchanges codes; anything else gets the 403 here. */
  private isOwnPage({
    request,
    response,
    config,
  }: {
    request: Request;
    response: Response;
    config: AuthConfig;
  }): boolean {
    response.setHeader("Cache-Control", NO_STORE);
    const origin = headerText(request.headers.origin);
    if (isFromOwnPage({ origin, ownUrl: config.clientId })) return true;

    // A foreign Origin is refused (and logged) by own-address-guard.ts already
    if (origin === undefined) this.logMissingOriginOnce();
    response.status(HttpStatus.FORBIDDEN).type("text/plain").send(OWN_ADDRESS_REFUSAL.origin);
    return false;
  }

  /** A proxy that drops Origin would lock everybody out: the log says so, once. */
  private logMissingOriginOnce(): void {
    if (this.hasLoggedMissingOrigin) return;
    this.hasLoggedMissingOrigin = true;
    this.logger.warn(
      "Refused a login without an Origin header (logged once): browsers always send one " +
        "with it; behind a reverse proxy, pass the Origin header on",
    );
  }

  private requireConfig(): AuthConfig {
    if (!this.config) throw new NotFoundException();

    return this.config;
  }
}
