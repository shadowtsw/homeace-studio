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
    const repository = new HttpHaLoginRepository(CONFIG);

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
    const repository = new HttpHaLoginRepository(CONFIG);

    expect(await repository.exchangeCode("used")).toBeNull();
    expect(await repository.refreshAccess("revoked")).toBeNull();
  });

  it("calls a server error or no answer 'unreachable', without the form in the message", async () => {
    const repository = new HttpHaLoginRepository(CONFIG);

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

    await expect(new HttpHaLoginRepository(CONFIG).exchangeCode("c")).rejects.toThrow(
      HaLoginUnreachableError,
    );
  });

  it("calls an answer cut off while reading 'unreachable' too (Session 260 F4)", async () => {
    const cutOff = new ReadableStream<Uint8Array>({
      start: (controller) => controller.error(new Error("socket hang up")),
    });
    fetchMock.mockResolvedValue(new Response(cutOff, { status: 200 }));

    await expect(new HttpHaLoginRepository(CONFIG).refreshAccess("r")).rejects.toThrow(
      HaLoginUnreachableError,
    );
  });

  it("revokes at /auth/revoke", async () => {
    fetchMock.mockResolvedValue(answer(200, {}));

    await new HttpHaLoginRepository(CONFIG).revoke("r1");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://ha:8123/auth/revoke");
    expect(new URLSearchParams(init?.body as URLSearchParams).get("token")).toBe("r1");
  });

  it("ends once when HA goes away while the WebSocket still connects", async () => {
    const sockets: ConnectingSocket[] = [];
    jest.spyOn(globalThis, "WebSocket", "get").mockReturnValue(recordInto(sockets));

    const asked = new HttpHaLoginRepository(CONFIG).currentUser("a");
    sockets[0].emit("error");

    await expect(asked).rejects.toThrow(HaLoginUnreachableError);
    expect(sockets[0].closeCalls).toBe(1);
  });
});

/**
 * A WebSocket HA has not accepted yet. As in Node, `close()` then fails the connection, which
 * calls the "error" listeners again before it returns.
 */
class ConnectingSocket {
  closeCalls = 0;
  private readonly listeners = new Map<string, (() => void)[]>();

  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  emit(type: string): void {
    this.listeners.get(type)?.forEach((listener) => listener());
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
