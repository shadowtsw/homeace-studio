import { Logger } from "@nestjs/common";

import { HaConnectionService } from "../../ha/ha-connection.service";
import type { HaEndpoint } from "../../ha/ha-endpoint";
import { FlowRunsService } from "./flow-runs.service";
import { HaFlowRunRepository } from "./ha-flow-run.repository";

/**
 * Session 126, finding 3 (0.17.3): right after the connection to HA dropped, "Ausführen" waited 15 s
 * and said "antwortet nicht rechtzeitig", although HA had started the run. The click connected again
 * at once, but the events were subscribed again only by the timer up to 5 s later, so the start went
 * unseen. Played here with the real connection against an HA that, like the real one, handles a
 * connection's messages in order and reports only what is subscribed by then.
 */

const ENTITY = "automation.hall";
const BEFORE = "2026-12-21T03:00:00.000001+00:00";
const STARTED = "2026-12-21T03:40:00.000002+00:00";
const ENDPOINT: HaEndpoint = {
  restUrl: "http://ha.local:8123/api",
  websocketUrl: "ws://ha.local:8123/api/websocket",
  token: "token",
  isAddon: false,
};

const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
const runAttributes = (lastTriggered: string, current: number) => ({
  mode: "single",
  current,
  last_triggered: lastTriggered,
});

type Listener = (event: { data?: string }) => void;

/** HA's side of one WebSocket connection; a run started here goes on (its call is never answered). */
class FakeHaSocket {
  static instances: FakeHaSocket[] = [];
  static lastTriggered = BEFORE;
  readonly subscribed = new Set<unknown>();
  private readonly listeners = new Map<string, Listener[]>();

  constructor(readonly url: string) {
    FakeHaSocket.instances.push(this);
    setImmediate(() => this.reply({ type: "auth_required" }));
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  /** Taken in order and at once, as HA registers a subscription before the next message. */
  send(data: string): void {
    const message = JSON.parse(data) as Record<string, unknown>;
    const { id, type } = message;
    const result = (value: unknown = null) =>
      this.reply({ id, type: "result", success: true, result: value });

    if (type === "auth") this.reply({ type: "auth_ok", ha_version: "2026.12.3" });
    if (type === "subscribe_events") this.subscribed.add(message.event_type);
    if (type === "subscribe_events" || type === "unsubscribe_events") result();
    if (type === "subscribe_entities") {
      result();
      const a = { [ENTITY]: { s: "on", a: runAttributes(FakeHaSocket.lastTriggered, 0) } };
      this.reply({ id, type: "event", event: { a } });
    }
    if (type === "call_service") this.startRun();
  }

  close(): void {
    for (const listener of this.listeners.get("close") ?? []) listener({});
  }

  private startRun(): void {
    const before = FakeHaSocket.lastTriggered;
    FakeHaSocket.lastTriggered = STARTED;
    if (!this.subscribed.has("state_changed")) return;
    const data = {
      entity_id: ENTITY,
      old_state: { attributes: runAttributes(before, 0) },
      new_state: { attributes: runAttributes(STARTED, 1), context: { id: "run", parent_id: "x" } },
    };
    this.reply({ type: "event", event: { event_type: "state_changed", data } });
  }

  private reply(message: Record<string, unknown>): void {
    setImmediate(() => {
      for (const listener of this.listeners.get("message") ?? []) {
        listener({ data: JSON.stringify(message) });
      }
    });
  }
}

describe("„Ausführen“ right after the connection to HA dropped (Session 126, finding 3)", () => {
  const originalWebSocket = globalThis.WebSocket;
  let ha: HaConnectionService;

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["setImmediate"] });
    FakeHaSocket.instances = [];
    FakeHaSocket.lastTriggered = BEFORE;
    globalThis.WebSocket = FakeHaSocket as unknown as typeof WebSocket;
    ha = new HaConnectionService(ENDPOINT);
  });

  afterEach(() => {
    ha.onModuleDestroy();
    jest.useRealTimers();
    globalThis.WebSocket = originalWebSocket;
  });

  it("says it began, at once, without waiting for the timer that subscribes again", async () => {
    const repository = new HaFlowRunRepository(ha);
    repository.onModuleInit();
    for (let step = 0; step < 5; step += 1) await flush();
    expect(FakeHaSocket.instances[0]?.subscribed.has("state_changed")).toBe(true);
    FakeHaSocket.instances[0]?.close();

    let isAnswered = false;
    // Without an answer the end of the test drops the call; that must not fail the run of Jest
    void new FlowRunsService(repository).start({ entityId: ENTITY, name: "Hall" }).then(
      () => (isAnswered = true),
      () => undefined,
    );
    for (let step = 0; step < 20; step += 1) await flush();

    // No clock has moved: neither the 5 s of the timer nor the 15 s of HA's answer
    expect(FakeHaSocket.instances).toHaveLength(2);
    expect(isAnswered).toBe(true);
  });
});
