import { HttpStatus } from "@nestjs/common";

import { isRecord } from "../../common/utils/record";
import type { HaBanNotice } from "../../ha/ha-ban-notice";
import { readLimited } from "../../ha/ha-rest.service";
import type { HaTokenGate } from "../../ha/ha-token-gate";
import { HA_MESSAGE, LOCAL_WEBSOCKET_PATH } from "../../ha/ha.constants";
import type { AuthConfig } from "../auth-config";
import { AUTH_LIMITS, AUTH_TIMING } from "../auth.constants";
import {
  HaLoginUnreachableError,
  type HaLoginRepository,
  type HaLoginUser,
  type HaTokens,
} from "./login.repository";

/** HA's OAuth endpoints below HA_URL. */
const HA_AUTH_PATH = { token: "/auth/token", revoke: "/auth/revoke" } as const;
const GRANT_TYPE = { code: "authorization_code", refresh: "refresh_token" } as const;
const CURRENT_USER_COMMAND = "auth/current_user";
const CURRENT_USER_REQUEST_ID = 1;
const HTTP_SCHEME_START = /^http/;
/** Plain numbers: fetch's status is a number, Nest's HttpStatus an enum. */
const STATUS_OK: number = HttpStatus.OK;
const FIRST_SERVER_ERROR_STATUS: number = HttpStatus.INTERNAL_SERVER_ERROR;

type FormAnswer = { status: number; body: unknown };

export type HttpHaLoginOptions = {
  config: AuthConfig;
  /** HA_TOKEN, only to make HA forget failed logins. */
  ownToken: string;
  /** Shared with HaConnectionService: after a refused HA_TOKEN HA is left alone. */
  tokenGate: HaTokenGate;
  banNotice: HaBanNotice;
};

/** Talks to HA directly (HA_URL), with the user's own tokens. */
export class HttpHaLoginRepository implements HaLoginRepository {
  private readonly config: AuthConfig;
  private readonly ownToken: string;
  private readonly tokenGate: HaTokenGate;
  private readonly banNotice: HaBanNotice;

  constructor({ config, ownToken, tokenGate, banNotice }: HttpHaLoginOptions) {
    this.config = config;
    this.ownToken = ownToken;
    this.tokenGate = tokenGate;
    this.banNotice = banNotice;
  }

  async exchangeCode(code: string): Promise<HaTokens | null> {
    const answer = await this.postForm({
      path: HA_AUTH_PATH.token,
      fields: { grant_type: GRANT_TYPE.code, code, client_id: this.config.clientId },
    });
    if (!isAccepted(answer)) return null;

    const accessToken = textField({ body: answer.body, name: "access_token" });
    const refreshToken = textField({ body: answer.body, name: "refresh_token" });
    if (!accessToken || !refreshToken) throw new HaLoginUnreachableError("tokens missing");

    return { accessToken, refreshToken };
  }

  async refreshAccess(refreshToken: string): Promise<string | null> {
    // A refusal here would count too, and no login with HA_TOKEN could clear it
    this.tokenGate.assertOpen();

    const answer = await this.postForm({
      path: HA_AUTH_PATH.token,
      fields: {
        grant_type: GRANT_TYPE.refresh,
        refresh_token: refreshToken,
        client_id: this.config.clientId,
      },
    });
    if (!isAccepted(answer)) return null;

    const accessToken = textField({ body: answer.body, name: "access_token" });
    if (!accessToken) throw new HaLoginUnreachableError("access token missing");

    return accessToken;
  }

  async currentUser(accessToken: string): Promise<HaLoginUser | null> {
    const result = await this.askWebSocket(accessToken);
    if (result === null) return null;

    const id = textField({ body: result, name: "id" });
    const name = textField({ body: result, name: "name" });
    if (!id) throw new HaLoginUnreachableError("user without ID");

    return { id, name: name || id, isAdmin: isRecord(result) && result.is_admin === true };
  }

  async revoke(refreshToken: string): Promise<void> {
    await this.postForm({ path: HA_AUTH_PATH.revoke, fields: { token: refreshToken } });
  }

  async clearFailedLogins(): Promise<void> {
    if (this.tokenGate.isClosed) throw new HaLoginUnreachableError("HA_TOKEN was refused");

    const result = await this.askWebSocket(this.ownToken);
    if (result !== null) return;

    this.tokenGate.refused("login with HA_TOKEN");
    throw new HaLoginUnreachableError("HA_TOKEN was refused");
  }

  private askWebSocket(accessToken: string): Promise<unknown> {
    const websocketUrl = this.config.haUrl.replace(HTTP_SCHEME_START, "ws") + LOCAL_WEBSOCKET_PATH;

    return askOnce({ websocketUrl, accessToken });
  }

  /**
   * A form POST to HA; network errors, time-outs, server errors and HA's ban of this address become
   * "unreachable".
   */
  private async postForm({
    path,
    fields,
  }: {
    path: string;
    fields: Record<string, string>;
  }): Promise<FormAnswer> {
    let response: Response;
    try {
      response = await fetch(`${this.config.haUrl}${path}`, {
        method: "POST",
        body: new URLSearchParams(fields),
        signal: AbortSignal.timeout(AUTH_TIMING.haRequestMs),
        redirect: "error",
      });
    } catch {
      // The error text may hold the URL with the form; only the path is named
      throw new HaLoginUnreachableError(`no answer to ${path}`);
    }
    if (response.status >= FIRST_SERVER_ERROR_STATUS) {
      throw new HaLoginUnreachableError(`${response.status} from ${path}`);
    }

    let text: string;
    try {
      text = await readLimited({ response, what: path, maxBytes: AUTH_LIMITS.haAnswerBytes });
    } catch {
      // Too large (a proxy's error page) or cut off: like no answer, so the login ends as "failed"
      // on HomeAce's page instead of an error page (Session 260 F4)
      throw new HaLoginUnreachableError(`no readable answer to ${path}`);
    }
    // Says nothing about the user: a session must not end over it
    if (this.banNotice.isBanned({ status: response.status, text })) {
      throw new HaLoginUnreachableError("it has banned HomeAce's address");
    }

    return { status: response.status, body: parseJson(text) };
  }
}

function isAccepted(answer: FormAnswer): boolean {
  return answer.status === STATUS_OK;
}

function textField({ body, name }: { body: unknown; name: string }): string {
  const value = isRecord(body) ? body[name] : undefined;
  return typeof value === "string" ? value : "";
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/**
 * Opens HA's WebSocket with the user's access token, asks `auth/current_user` once and closes.
 *
 * @returns HA's result, or null when HA refuses the token.
 * @throws HaLoginUnreachableError when HA does not answer in time or hangs up.
 */
function askOnce({
  websocketUrl,
  accessToken,
}: {
  websocketUrl: string;
  accessToken: string;
}): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(websocketUrl);
    let isFinished = false;
    // Only once: `close()` on a socket that still connects calls the "error" listener again before
    // it returns, without end, and the overflowing stack would end the app
    const finish = (settle: () => void): void => {
      if (isFinished) return;
      isFinished = true;
      clearTimeout(timer);
      settle();
      socket.close();
    };
    const timer = setTimeout(() => {
      finish(() => reject(new HaLoginUnreachableError("no answer on the WebSocket")));
    }, AUTH_TIMING.haRequestMs);

    socket.addEventListener("message", (event) => {
      const raw = String(event.data);
      if (raw.length > AUTH_LIMITS.haAnswerBytes) {
        finish(() => reject(new HaLoginUnreachableError("answer too large")));
        return;
      }
      const message = parseJson(raw);
      const type = isRecord(message) ? message.type : undefined;

      if (type === HA_MESSAGE.authRequired) {
        socket.send(JSON.stringify({ type: HA_MESSAGE.auth, access_token: accessToken }));
      } else if (type === HA_MESSAGE.authOk) {
        socket.send(JSON.stringify({ id: CURRENT_USER_REQUEST_ID, type: CURRENT_USER_COMMAND }));
      } else if (type === HA_MESSAGE.authInvalid) {
        finish(() => resolve(null));
      } else if (type === HA_MESSAGE.result && isRecord(message)) {
        finish(() => resolve(message.success === true ? message.result : null));
      }
    });
    // After an answer these come too late and change nothing
    socket.addEventListener("error", () => {
      finish(() => reject(new HaLoginUnreachableError("WebSocket error")));
    });
    socket.addEventListener("close", () => {
      finish(() => reject(new HaLoginUnreachableError("WebSocket closed")));
    });
  });
}
