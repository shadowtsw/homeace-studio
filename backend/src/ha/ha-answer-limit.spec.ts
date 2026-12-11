import { Logger } from "@nestjs/common";

import { HaAnswerTooLargeError } from "./ha-answer-too-large.error";
import { HaConnectionService } from "./ha-connection.service";
import type { HaEndpoint } from "./ha-endpoint";
import { HaRestService } from "./ha-rest.service";

// Small limits, so the tests need no messages of many MB; the code reads them from here
const LIMIT = { general: 3_000, flow: 300 };
jest.mock("./ha.constants", () => ({
  ...jest.requireActual<Record<string, unknown>>("./ha.constants"),
  HA_ANSWER_MAX_BYTES: 3_000,
  HA_FLOW_ANSWER_MAX_BYTES: 300,
}));

type Listener = (event: { data?: string }) => void;

/** Plays Home Assistant's side of the WebSocket. */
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
    this.receiveRaw(JSON.stringify(message));
  }

  receiveRaw(data: string): void {
    this.emit("message", { data });
  }

  lastCommandId(): number {
    return Number(this.sent[this.sent.length - 1]?.id);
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

/**
 * A message of HA as HA writes it (id first), cut off after `bytes` without closing the JSON: if
 * the service parsed it, `JSON.parse` would throw and the test would fail.
 */
function brokenMessage({ id, type, bytes }: { id: number; type: string; bytes: number }): string {
  const head = `{"id":${id},"type":"${type}","success":true,"result":"`;
  return head + "x".repeat(bytes - head.length);
}

describe("the limit on HA's answers", () => {
  describe("over the WebSocket", () => {
    const originalWebSocket = globalThis.WebSocket;
    let service: HaConnectionService;
    let warn: jest.SpyInstance;

    beforeEach(() => {
      FakeSocket.instances = [];
      globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
      service = new HaConnectionService(ENDPOINT);
      warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    });

    afterEach(() => {
      service.onModuleDestroy();
      globalThis.WebSocket = originalWebSocket;
      warn.mockRestore();
    });

    async function logIn(): Promise<FakeSocket> {
      const socket = FakeSocket.instances[0];
      socket.receive({ type: "auth_required" });
      socket.receive({ type: "auth_ok", ha_version: "2026.12.2" });
      await flushPromises();
      return socket;
    }

    it("fails only the request whose answer is too large, unparsed; the connection stays", async () => {
      const flow = service.call({ type: "automation/config", maxAnswerBytes: LIMIT.flow });
      const socket = await logIn();
      const flowId = socket.lastCommandId();

      warn.mockClear();
      socket.receiveRaw(brokenMessage({ id: flowId, type: "result", bytes: LIMIT.flow + 1 }));

      await expect(flow).rejects.toBeInstanceOf(HaAnswerTooLargeError);
      // Logged once, here where it is found; the filter that answers the app adds no second line
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('"automation/config"'));
      const next = service.call<string>({ type: "get_config" });
      await flushPromises();
      socket.receive({ id: socket.lastCommandId(), type: "result", success: true, result: "ok" });
      await expect(next).resolves.toBe("ok");
      expect(FakeSocket.instances).toHaveLength(1);
    });

    it("reads an answer up to the limit of its request", async () => {
      const big = "x".repeat(LIMIT.flow * 2);
      const list = service.call<string>({ type: "get_states" });
      const socket = await logIn();

      socket.receive({ id: socket.lastCommandId(), type: "result", success: true, result: big });

      await expect(list).resolves.toBe(big);
    });

    it("holds every request to the general limit unless it names a narrower one", async () => {
      const list = service.call({ type: "get_states" });
      const socket = await logIn();

      socket.receiveRaw(
        brokenMessage({ id: socket.lastCommandId(), type: "result", bytes: LIMIT.general + 1 }),
      );

      await expect(list).rejects.toBeInstanceOf(HaAnswerTooLargeError);
    });

    it("counts bytes, not characters", async () => {
      // 120 characters of 3 bytes each: 360 bytes, over the limit of 300
      const flow = service.call({ type: "script/config", maxAnswerBytes: LIMIT.flow });
      const socket = await logIn();
      const head = `{"id":${socket.lastCommandId()},"type":"result","success":true,"result":"`;

      socket.receiveRaw(head + "€".repeat(120));

      await expect(flow).rejects.toBeInstanceOf(HaAnswerTooLargeError);
    });

    it("fails a snapshot whose first event is too large, and unsubscribes", async () => {
      const snapshot = service.snapshot({ type: "trigger_platforms/subscribe" });
      const socket = await logIn();
      const id = socket.lastCommandId();
      socket.receive({ id, type: "result", success: true, result: null });
      await flushPromises();

      socket.receiveRaw(brokenMessage({ id, type: "event", bytes: LIMIT.general + 1 }));

      await expect(snapshot).rejects.toBeInstanceOf(HaAnswerTooLargeError);
      await flushPromises();
      expect(socket.sent).toContainEqual(
        expect.objectContaining({ type: "unsubscribe_events", subscription: id }),
      );
    });

    it("drops a too large event nobody asked for, logs it once and keeps the events flowing", async () => {
      const handler = jest.fn();
      service.subscribe({ eventType: "state_changed", handler });
      const socket = await logIn();
      const id = socket.lastCommandId();
      socket.receive({ id, type: "result", success: true, result: null });
      await flushPromises();
      warn.mockClear();

      socket.receiveRaw(brokenMessage({ id, type: "event", bytes: LIMIT.general + 1 }));
      socket.receiveRaw(brokenMessage({ id, type: "event", bytes: LIMIT.general + 1 }));
      socket.receive({ id, type: "event", event: { event_type: "state_changed", data: {} } });

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(`(id ${id})`));
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it("drops a too large message without a readable id the same way", async () => {
      service.call({ type: "get_config" }).catch(() => undefined);
      const socket = await logIn();
      warn.mockClear();

      socket.receiveRaw(`{"type":"event","event":"${"x".repeat(LIMIT.general)}`);

      expect(warn).toHaveBeenCalledWith(expect.stringContaining("(id unknown)"));
    });

    it("reports each dropped event, never a late answer nobody waits for", async () => {
      const dropped = jest.fn();
      service.onEventDropped(dropped);
      service.subscribe({ eventType: "state_changed", handler: jest.fn() });
      const socket = await logIn();
      const id = socket.lastCommandId();
      socket.receive({ id, type: "result", success: true, result: null });
      await flushPromises();

      // An answer to a request already given up (no longer pending): no change in HA
      socket.receiveRaw(brokenMessage({ id: id + 50, type: "result", bytes: LIMIT.general + 1 }));
      expect(dropped).not.toHaveBeenCalled();

      // Events, also with a head that names nothing: maybe a change the UI missed, each time
      socket.receiveRaw(brokenMessage({ id, type: "event", bytes: LIMIT.general + 1 }));
      socket.receiveRaw(brokenMessage({ id, type: "event", bytes: LIMIT.general + 1 }));
      socket.receiveRaw(`{"type":"event","event":"${"x".repeat(LIMIT.general)}`);
      expect(dropped).toHaveBeenCalledTimes(3);
    });
  });

  describe("over REST", () => {
    const fetchMock = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
    const service = new HaRestService(ENDPOINT);

    beforeEach(() => {
      fetchMock.mockReset();
      global.fetch = fetchMock;
    });

    /** A body HA sends in pieces, without saying its length; counts the pieces read. */
    function streamed(pieces: string[]): { response: Response; read: () => number } {
      let read = 0;
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          const piece = pieces[read];
          if (piece === undefined) {
            controller.close();
            return;
          }
          read += 1;
          controller.enqueue(encoder.encode(piece));
        },
      });
      return { response: new Response(body, { status: 200 }), read: () => read };
    }

    it("stops reading as soon as the body passes the limit", async () => {
      const piece = "x".repeat(200);
      const { response, read } = streamed([`{"a":"${piece}`, piece, piece, piece, piece, `"}`]);
      fetchMock.mockResolvedValue(response);

      const flow = service.get("config/automation/config/1", { maxAnswerBytes: LIMIT.flow });

      await expect(flow).rejects.toBeInstanceOf(HaAnswerTooLargeError);
      // Two pieces pass the limit; the stream fetches at most one more ahead, never the rest
      expect(read()).toBeLessThanOrEqual(3);
    });

    it("refuses at once when HA says ahead that the body is too large", async () => {
      const body = JSON.stringify({ a: "x".repeat(LIMIT.flow) });
      fetchMock.mockResolvedValue(
        new Response(body, { status: 200, headers: { "content-length": String(body.length) } }),
      );

      const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
      try {
        await expect(
          service.get("config/script/config/s", { maxAnswerBytes: LIMIT.flow }),
        ).rejects.toBeInstanceOf(HaAnswerTooLargeError);
        // Logged once where it is found, like on the WebSocket (the filter logs none)
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("GET config/script/config/s"));
      } finally {
        warn.mockRestore();
      }
    });

    it("reads a body within the limit whole, also when it comes in pieces", async () => {
      const { response } = streamed(['{"alias":', '"Küche"}']);
      fetchMock.mockResolvedValue(response);

      await expect(
        service.get("config/automation/config/1", { maxAnswerBytes: LIMIT.flow }),
      ).resolves.toEqual({ alias: "Küche" });
    });

    it("holds every answer to the general limit", async () => {
      fetchMock.mockResolvedValue(
        new Response(JSON.stringify({ a: "x".repeat(LIMIT.general) }), { status: 200 }),
      );

      await expect(service.post({ path: "config/x", body: {} })).rejects.toBeInstanceOf(
        HaAnswerTooLargeError,
      );
    });
  });
});
