import type { Logger } from "@nestjs/common";

import { HaBanNotice } from "../../ha/ha-ban-notice";
import { HaTokenGate, HaTokenRejectedError } from "../../ha/ha-token-gate";
import type { AuthConfig } from "../auth-config";
import { HaLoginUnreachableError } from "./login.repository";
import { HttpHaLoginRepository } from "./ha-login.repository";

const CONFIG: AuthConfig = {
  clientId: "http://nas:8099/",
  redirectUri: "http://nas:8099/api/auth/callback",
  haPublicUrl: "http://ha.example:8123",
  haUrl: "http://ha:8123",
  isSecure: false,
};

function repositoryWith({
  tokenGate = new HaTokenGate(false),
  banNotice = new HaBanNotice(CONFIG.haUrl, { warn: jest.fn() }),
}: { tokenGate?: HaTokenGate; banNotice?: HaBanNotice } = {}): HttpHaLoginRepository {
  return new HttpHaLoginRepository({ config: CONFIG, ownToken: "own-token", tokenGate, banNotice });
}

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

describe("HttpHaLoginRepository", () => {
  const fetchMock = jest.fn<Promise<Response>, Parameters<typeof fetch>>();

  beforeEach(() => {
    fetchMock.mockReset();
    jest.spyOn(globalThis, "fetch").mockImplementation(fetchMock);
  });

  afterEach(() => jest.restoreAllMocks());

  it("exchanges a code at HA_URL with HomeAce's client ID", async () => {
    fetchMock.mockResolvedValue(answer(200, { access_token: "a", refresh_token: "r" }));
    const repository = repositoryWith();

    expect(await repository.exchangeCode("code1")).toEqual({ accessToken: "a", refreshToken: "r" });
    const [url, init] = fetchMock.mock.calls[0];
    const form = new URLSearchParams(init?.body as URLSearchParams);
    expect(url).toBe("http://ha:8123/auth/token");
    expect(form.get("grant_type")).toBe("authorization_code");
    expect(form.get("client_id")).toBe(CONFIG.clientId);
    expect(init?.redirect).toBe("error");
  });

  it("takes HA's refusal as an answer (null), not as unreachable", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(answer(400, { error: "invalid_grant" })));
    const repository = repositoryWith();

    expect(await repository.exchangeCode("used")).toBeNull();
    expect(await repository.refreshAccess("revoked")).toBeNull();
  });

  it("calls a server error or no answer 'unreachable', without the form in the message", async () => {
    const repository = repositoryWith();

    fetchMock.mockResolvedValueOnce(answer(502, {}));
    await expect(repository.refreshAccess("secret-refresh")).rejects.toThrow(
      HaLoginUnreachableError,
    );

    fetchMock.mockRejectedValueOnce(
      new Error("connect ECONNREFUSED http://ha:8123?refresh_token=x"),
    );
    const error: unknown = await repository
      .refreshAccess("secret-refresh")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HaLoginUnreachableError);
    expect(String(error)).not.toContain("secret-refresh");
    expect(String(error)).not.toContain("refresh_token=");
  });

  it("does not read an answer larger than the limit: 'unreachable', so the login ends as failed", async () => {
    fetchMock.mockResolvedValue(
      answer(200, { access_token: "a".repeat(70_000), refresh_token: "r" }),
    );

    await expect(repositoryWith().exchangeCode("c")).rejects.toThrow(HaLoginUnreachableError);
  });

  it("calls an answer cut off while reading 'unreachable' too (Session 260 F4)", async () => {
    const cutOff = new ReadableStream<Uint8Array>({
      start: (controller) => controller.error(new Error("socket hang up")),
    });
    fetchMock.mockResolvedValue(new Response(cutOff, { status: 200 }));

    await expect(repositoryWith().refreshAccess("r")).rejects.toThrow(HaLoginUnreachableError);
  });

  it("takes HA's ban of this address for 'unreachable', and names it; a refused user stays a refusal", async () => {
    const warn = jest.fn();
    const repository = repositoryWith({ banNotice: new HaBanNotice(CONFIG.haUrl, { warn }) });

    fetchMock.mockResolvedValueOnce(new Response("403: Forbidden", { status: 403 }));
    await expect(repository.refreshAccess("r")).rejects.toThrow(HaLoginUnreachableError);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("ip_bans.yaml"));

    fetchMock.mockResolvedValueOnce(answer(403, { error: "access_denied" }));
    expect(await repository.refreshAccess("r")).toBeNull();
  });

  it("makes HA forget failed logins by logging in with HA_TOKEN", async () => {
    const sockets: ConnectingSocket[] = [];
    jest.spyOn(globalThis, "WebSocket", "get").mockReturnValue(recordInto(sockets));

    const cleared = repositoryWith().clearFailedLogins();
    sockets[0].receive({ type: "auth_required" });
    sockets[0].receive({ type: "auth_ok" });
    sockets[0].receive({ type: "result", success: true, result: { id: "u" } });

    await expect(cleared).resolves.toBeUndefined();
    expect(sockets[0].sent[0]).toEqual({ type: "auth", access_token: "own-token" });
  });

  it("leaves HA alone with an HA_TOKEN it refused", async () => {
    const sockets: ConnectingSocket[] = [];
    jest.spyOn(globalThis, "WebSocket", "get").mockReturnValue(recordInto(sockets));
    const error = jest.fn();
    const tokenGate = new HaTokenGate(true, { error } as unknown as Logger);
    const repository = repositoryWith({ tokenGate });

    const cleared = repository.clearFailedLogins();
    sockets[0].receive({ type: "auth_invalid" });

    await expect(cleared).rejects.toThrow(HaLoginUnreachableError);
    await expect(repository.clearFailedLogins()).rejects.toThrow(HaLoginUnreachableError);
    expect(sockets).toHaveLength(1);
    expect(error).toHaveBeenCalledTimes(1);

    await expect(repository.refreshAccess("r1")).rejects.toThrow(HaTokenRejectedError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("revokes at /auth/revoke", async () => {
    fetchMock.mockResolvedValue(answer(200, {}));

    await repositoryWith().revoke("r1");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://ha:8123/auth/revoke");
    expect(new URLSearchParams(init?.body as URLSearchParams).get("token")).toBe("r1");
  });

  it("ends once when HA goes away while the WebSocket still connects", async () => {
    const sockets: ConnectingSocket[] = [];
    jest.spyOn(globalThis, "WebSocket", "get").mockReturnValue(recordInto(sockets));

    const asked = repositoryWith().currentUser("a");
    sockets[0].emit("error");

    await expect(asked).rejects.toThrow(HaLoginUnreachableError);
    expect(sockets[0].closeCalls).toBe(1);
  });
});

/**
 * A WebSocket HA has not accepted yet, unless a test lets HA speak. As in Node, `close()` then fails the connection, which
 * calls the "error" listeners again before it returns.
 */
class ConnectingSocket {
  closeCalls = 0;
  readonly sent: unknown[] = [];
  private readonly listeners = new Map<string, ((event: { data: string }) => void)[]>();

  addEventListener(type: string, listener: (event: { data: string }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  emit(type: string, data = ""): void {
    this.listeners.get(type)?.forEach((listener) => listener({ data }));
  }

  /** HA says something. */
  receive(message: unknown): void {
    this.emit("message", JSON.stringify(message));
  }

  send(text: string): void {
    this.sent.push(JSON.parse(text));
  }

  close(): void {
    this.closeCalls++;
    this.emit("error");
  }
}

function recordInto(sockets: ConnectingSocket[]): typeof WebSocket {
  return class extends ConnectingSocket {
    constructor() {
      super();
      sockets.push(this);
    }
  } as unknown as typeof WebSocket;
}
