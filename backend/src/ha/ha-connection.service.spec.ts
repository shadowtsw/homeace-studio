import { Logger } from "@nestjs/common";

import { HaCommandError } from "./ha-command.error";
import { HaConnectionService } from "./ha-connection.service";
import type { HaEndpoint } from "./ha-endpoint";
import { HaTimeoutError } from "./ha-timeout.error";
import { HA_TOKEN_RETRY_MS, HaTokenGate, HaTokenRejectedError } from "./ha-token-gate";
import { HaUnreachableError } from "./ha-unreachable.error";
import { HA_REQUEST_TIMEOUT_MS } from "./ha.constants";

type Listener = (event: { data?: string }) => void;

/** Stands in for the global WebSocket so tests can play Home Assistant's side. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  readonly sent: Record<string, unknown>[] = [];
  private readonly listeners = new Map<string, Listener[]>();

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(): void {
    this.emit("close", {});
  }

  receive(message: Record<string, unknown>): void {
    this.emit("message", { data: JSON.stringify(message) });
  }

  lastCommandId(): number {
    const lastMessage = this.sent[this.sent.length - 1];
    return Number(lastMessage.id);
  }

  private emit(type: string, event: { data?: string }): void {
    (this.listeners.get(type) ?? []).forEach((listener) => listener(event));
  }
}

const ENDPOINT: HaEndpoint = {
  restUrl: "http://ha.local:8123/api",
  websocketUrl: "ws://ha.local:8123/api/websocket",
  token: "token",
  isAddon: false,
};
const flushPromises = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** Starts a command and plays a successful login, so the command reaches the socket. */
async function startLoggedIn<T>(
  service: HaConnectionService,
  type: string,
): Promise<{ socket: FakeSocket; result: Promise<T> }> {
  const result = service.call<T>({ type });
  const socket = FakeSocket.instances[0];

  socket.receive({ type: "auth_required" });
  socket.receive({ type: "auth_ok", ha_version: "2026.11.2" });
  await flushPromises();

  return { socket, result };
}

describe("HaConnectionService", () => {
  const originalWebSocket = globalThis.WebSocket;
  let service: HaConnectionService;

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    FakeSocket.instances = [];
    globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
    service = new HaConnectionService(ENDPOINT);
  });

  afterEach(() => {
    service.onModuleDestroy();
    jest.useRealTimers();
    globalThis.WebSocket = originalWebSocket;
  });

  /** Plays a successful login on a socket the service opened on its own. */
  async function logIn(socket: FakeSocket): Promise<void> {
    socket.receive({ type: "auth_required" });
    socket.receive({ type: "auth_ok", ha_version: "2026.11.2" });
    await flushPromises();
  }

  function subscriptionsOn(socket: FakeSocket): Record<string, unknown>[] {
    return socket.sent.filter((message) => message.type === "subscribe_events");
  }

  it("subscribes once per event type and forwards only matching events", async () => {
    const first = jest.fn();
    const second = jest.fn();

    service.subscribe({ eventType: "state_changed", handler: first });
    service.subscribe({ eventType: "state_changed", handler: second });
    const socket = FakeSocket.instances[0];
    await logIn(socket);
    socket.receive({ id: socket.lastCommandId(), type: "result", success: true, result: null });

    socket.receive({ type: "event", event: { event_type: "state_changed", data: {} } });
    socket.receive({ type: "event", event: { event_type: "call_service", data: {} } });

    expect(subscriptionsOn(socket)).toEqual([
      expect.objectContaining({ event_type: "state_changed" }),
    ]);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("reconnects on its own after a drop and subscribes again", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    service.subscribe({ eventType: "state_changed", handler: jest.fn() });
    const first = FakeSocket.instances[0];
    await logIn(first);
    first.receive({ id: first.lastCommandId(), type: "result", success: true, result: null });

    first.close();
    expect(FakeSocket.instances).toHaveLength(1);

    jest.advanceTimersByTime(5_000);
    const second = FakeSocket.instances[1];
    await logIn(second);

    expect(subscriptionsOn(second)).toEqual([
      expect.objectContaining({ event_type: "state_changed" }),
    ]);
  });

  describe("a command that reconnects before the timer (Session 126, finding 3)", () => {
    // HA handles the messages of a connection in order and registers a subscription at once, so
    // what is sent before a command is heard for it: the start of a run that "Ausführen" waits for.
    const typesOn = (socket: FakeSocket): unknown[] => socket.sent.map((message) => message.type);

    async function dropped(): Promise<FakeSocket> {
      jest.useFakeTimers({ doNotFake: ["setImmediate"] });
      service.subscribe({ eventType: "state_changed", handler: jest.fn() });
      service.subscribe({ eventType: "automation_reloaded", handler: jest.fn() });
      const first = FakeSocket.instances[0];
      await logIn(first);
      for (const { id } of subscriptionsOn(first)) {
        first.receive({ id, type: "result", success: true, result: null });
      }
      first.close();
      void service.call({ type: "call_service" }).catch(() => undefined);
      const second = FakeSocket.instances[1];
      await logIn(second);
      return second;
    }

    it("sends every subscription again before the command", async () => {
      const second = await dropped();

      expect(typesOn(second)).toEqual([
        "auth",
        "subscribe_events",
        "subscribe_events",
        "call_service",
      ]);
      expect(subscriptionsOn(second)).toEqual([
        expect.objectContaining({ event_type: "state_changed" }),
        expect.objectContaining({ event_type: "automation_reloaded" }),
      ]);
    });

    it("does not send them twice when the timer would have run", async () => {
      const second = await dropped();

      await jest.advanceTimersByTimeAsync(10_000);

      expect(subscriptionsOn(second)).toHaveLength(2);
      expect(FakeSocket.instances).toHaveLength(2);
    });

    it("tells who keeps state once they are back, and tries again when HA refuses one", async () => {
      const restored = jest.fn();
      service.onRestored(restored);
      const second = await dropped();
      const [stateChanged, reloaded] = subscriptionsOn(second);
      second.receive({ id: stateChanged?.id, type: "result", success: true, result: null });
      second.receive({ id: reloaded?.id, type: "result", success: false, error: { code: "x" } });
      await flushPromises();

      expect(restored).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(5_000);
      for (const { id } of subscriptionsOn(second).slice(2)) {
        second.receive({ id, type: "result", success: true, result: null });
      }
      await flushPromises();

      expect(subscriptionsOn(second)).toHaveLength(4);
      expect(restored).toHaveBeenCalledTimes(1);
    });

    it("sends a subscription added meanwhile once, with the others", async () => {
      jest.useFakeTimers({ doNotFake: ["setImmediate"] });
      service.subscribe({ eventType: "state_changed", handler: jest.fn() });
      const first = FakeSocket.instances[0];
      await logIn(first);
      first.receive({ id: first.lastCommandId(), type: "result", success: true, result: null });
      first.close();

      service.subscribe({ eventType: "call_service", handler: jest.fn() });
      void service.call({ type: "get_states" }).catch(() => undefined);
      await logIn(FakeSocket.instances[1]);

      expect(subscriptionsOn(FakeSocket.instances[1])).toEqual([
        expect.objectContaining({ event_type: "state_changed" }),
        expect.objectContaining({ event_type: "call_service" }),
      ]);
    });
  });

  it("never sends a text with half a character pair, so HA keeps the connection", async () => {
    const { socket, result } = await startLoggedIn(service, "config/entity_registry/list");
    socket.receive({ id: socket.lastCommandId(), type: "result", success: true, result: [] });
    await result;
    const sentBefore = socket.sent.length;

    const refused = service.call({
      type: "config/entity_registry/update",
      payload: { entity_id: "light.kitchen", icon: "mdi:lamp\ud800" },
    });

    await expect(refused).rejects.toMatchObject({
      response: {
        message: "VALIDATION_FAILED",
        fields: [{ field: "icon", message: "INVALID_VALUE" }],
      },
    });
    expect(socket.sent).toHaveLength(sentBefore);

    const next = service.call({ type: "config/entity_registry/list" });
    await flushPromises();
    socket.receive({ id: socket.lastCommandId(), type: "result", success: true, result: [] });
    await expect(next).resolves.toEqual([]);
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it("says HA did not answer in time when a command gets no result", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    const { result } = await startLoggedIn(service, "config/config_entries/flow");
    const settled = result.catch((error: unknown) => error);

    jest.advanceTimersByTime(HA_REQUEST_TIMEOUT_MS);

    expect(await settled).toBeInstanceOf(HaTimeoutError);
  });

  it("does not end the app when the first event times out while the subscription still waits", async () => {
    // Node ends the app on an unhandled rejection, and Jest fails the test on one. The request
    // hangs here on purpose: in real Node the first event's timer runs as a task of its own
    // before the request's timer of the same length, so nothing else would handle it in time.
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    const hanging = new Promise<unknown>(() => undefined);
    const internals = service as unknown as { request: () => Promise<unknown> };
    jest.spyOn(internals, "request").mockReturnValue(hanging);
    const result = service.snapshot({ type: "subscribe_entities" });
    void result.catch(() => undefined);
    await logIn(FakeSocket.instances[0]);

    await jest.advanceTimersByTimeAsync(HA_REQUEST_TIMEOUT_MS);
    await flushPromises();
    await flushPromises();

    expect(jest.getTimerCount()).toBe(0);
  });

  it("says HA did not answer in time when a subscription gets no answer at all", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    const result = service.snapshot({ type: "subscribe_entities" });
    const settled = result.catch((error: unknown) => error);
    await logIn(FakeSocket.instances[0]);

    await jest.advanceTimersByTimeAsync(HA_REQUEST_TIMEOUT_MS);

    expect(await settled).toBeInstanceOf(HaTimeoutError);
  });

  it("logs in with the token and resolves the command result", async () => {
    const { socket, result } = await startLoggedIn<string[]>(service, "get_states");

    expect(socket.url).toBe("ws://ha.local:8123/api/websocket");
    expect(socket.sent[0]).toEqual({ type: "auth", access_token: "token" });
    expect(socket.sent[1]).toMatchObject({ type: "get_states" });

    socket.receive({ id: socket.lastCommandId(), type: "result", success: true, result: ["a"] });

    await expect(result).resolves.toEqual(["a"]);
  });

  it("rejects with HaCommandError when HA reports an error", async () => {
    const { socket, result } = await startLoggedIn(service, "automation/config");
    const sentBefore = socket.sent.length;

    socket.receive({
      id: socket.lastCommandId(),
      type: "result",
      success: false,
      error: { code: "not_found", message: "Entity not found" },
    });

    await expect(result).rejects.toEqual(new HaCommandError("not_found", "Entity not found"));
    // Only "Unknown command" makes it ask whether HA still starts
    expect(socket.sent).toHaveLength(sentBefore);
  });

  describe("a command HA does not know (it may still be starting)", () => {
    const UNKNOWN = { code: "unknown_command", message: "Unknown command." };

    /** HA refuses the last command as unknown; resolves once the service has asked `get_config`. */
    async function refuseAsUnknown(socket: FakeSocket): Promise<number> {
      socket.receive({
        id: socket.lastCommandId(),
        type: "result",
        success: false,
        error: UNKNOWN,
      });
      await flushPromises();
      expect(socket.sent.at(-1)).toMatchObject({ type: "get_config" });
      return socket.lastCommandId();
    }

    it("says HA is not reachable while HA starts, for a command and for a subscription's data", async () => {
      // A subscription whose command fails leaves the timer of its first event behind
      jest.useFakeTimers({ doNotFake: ["setImmediate"] });
      const { socket, result } = await startLoggedIn(service, "automation/config");
      const settled = result.catch((error: unknown) => error);
      const asked = await refuseAsUnknown(socket);
      socket.receive({
        id: asked,
        type: "result",
        success: true,
        result: { state: "NOT_RUNNING" },
      });

      // Said as "kurz nicht erreichbar" (503), not as an unexpected error (500)
      const error = await settled;
      expect(error).toBeInstanceOf(HaUnreachableError);
      expect((error as Error).message).toContain("still starting (NOT_RUNNING)");
      expect((error as Error).cause).toEqual(new HaCommandError(UNKNOWN.code, UNKNOWN.message));

      const data = service.snapshot({ type: "trigger_platforms/subscribe" });
      const dataSettled = data.catch((dataError: unknown) => dataError);
      await flushPromises();
      const askedAgain = await refuseAsUnknown(socket);
      socket.receive({
        id: askedAgain,
        type: "result",
        success: true,
        result: { state: "STARTING" },
      });

      expect(await dataSettled).toBeInstanceOf(HaUnreachableError);
    });

    it("stays the command's own error once HA has started", async () => {
      const { socket, result } = await startLoggedIn(service, "tag/list");
      const settled = result.catch((error: unknown) => error);
      const asked = await refuseAsUnknown(socket);
      socket.receive({ id: asked, type: "result", success: true, result: { state: "RUNNING" } });

      expect(await settled).toEqual(new HaCommandError(UNKNOWN.code, UNKNOWN.message));
      // Asked once per refused command, nothing after it
      expect(socket.sent.filter((message) => message.type === "get_config")).toHaveLength(1);
      expect(socket.sent.at(-1)).toMatchObject({ type: "get_config" });
    });

    it("says the drop when HA goes away while asked, and its own error when HA does not answer the question", async () => {
      const dropped = await startLoggedIn(service, "script/config");
      const droppedSettled = dropped.result.catch((error: unknown) => error);
      await refuseAsUnknown(dropped.socket);
      dropped.socket.close();

      const dropError = await droppedSettled;
      expect(dropError).toBeInstanceOf(HaUnreachableError);
      expect((dropError as Error).message).toBe("Home Assistant disconnected");

      jest.useFakeTimers({ doNotFake: ["setImmediate"] });
      const silent = service.call({ type: "script/config" });
      const silentSettled = silent.catch((error: unknown) => error);
      const socket = FakeSocket.instances[1];
      await logIn(socket);
      await refuseAsUnknown(socket);
      await jest.advanceTimersByTimeAsync(HA_REQUEST_TIMEOUT_MS);

      expect(await silentSettled).toEqual(new HaCommandError(UNKNOWN.code, UNKNOWN.message));
    });
  });

  it("rejects when HA refuses the token", async () => {
    const result = service.call({ type: "get_states" });
    const socket = FakeSocket.instances[0];

    socket.receive({ type: "auth_required" });
    socket.receive({ type: "auth_invalid", message: "Invalid access token" });

    await expect(result).rejects.toThrow("Home Assistant rejected the token");
  });

  it("rejects open commands on disconnect and reconnects on the next command", async () => {
    const { socket, result } = await startLoggedIn(service, "get_states");

    socket.close();
    await expect(result).rejects.toThrow("Home Assistant disconnected");
    // Said as "kurz nicht erreichbar", not as an unexpected error (Fund 85 c)
    await expect(result).rejects.toBeInstanceOf(HaUnreachableError);

    void service.call({ type: "get_states" }).catch(() => undefined);
    expect(FakeSocket.instances).toHaveLength(2);
  });

  describe("after HA refused the token (outside HA)", () => {
    const refuse = (socket: FakeSocket): void => {
      socket.receive({ type: "auth_required" });
      socket.receive({ type: "auth_invalid", message: "Invalid access token" });
      socket.close();
    };

    beforeEach(() => {
      service.onModuleDestroy();
      service = new HaConnectionService(ENDPOINT, new HaTokenGate(true));
    });

    it("sends nothing to HA for the next commands, they fail at once", async () => {
      const first = service.call({ type: "get_states" });
      refuse(FakeSocket.instances[0]);
      await expect(first).rejects.toThrow("Home Assistant rejected the token");

      await expect(service.call({ type: "get_states" })).rejects.toBeInstanceOf(
        HaTokenRejectedError,
      );
      expect(FakeSocket.instances).toHaveLength(1);
    });

    it("reconnects only after the wait, not every few seconds", async () => {
      jest.useFakeTimers({ doNotFake: ["setImmediate"] });
      service.subscribe({ eventType: "state_changed", handler: jest.fn() });
      refuse(FakeSocket.instances[0]);
      await flushPromises();

      jest.advanceTimersByTime(HA_TOKEN_RETRY_MS - 1_000);
      await flushPromises();
      expect(FakeSocket.instances).toHaveLength(1);

      jest.advanceTimersByTime(1_000);
      await flushPromises();
      expect(FakeSocket.instances).toHaveLength(2);
    });
  });

  it("without an active gate (the app inside HA) tries again on the next command, as before", async () => {
    const first = service.call({ type: "get_states" });
    const socket = FakeSocket.instances[0];
    socket.receive({ type: "auth_required" });
    socket.receive({ type: "auth_invalid", message: "Invalid access token" });
    await expect(first).rejects.toThrow("Home Assistant rejected the token");

    void service.call({ type: "get_states" }).catch(() => undefined);
    expect(FakeSocket.instances).toHaveLength(2);
  });
});
