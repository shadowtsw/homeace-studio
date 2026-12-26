import { Inject, Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";

import { requireWholeCharacters } from "src/common/utils/half-character";
import { HaAnswerTooLargeError } from "./ha-answer-too-large.error";
import { HaCommandError } from "./ha-command.error";
import type {
  HaCallOptions,
  HaEventHandler,
  HaMessage,
  HaSnapshotOptions,
  HaSubscribeOptions,
  PendingRequest,
  SnapshotWaiter,
} from "./ha-connection.types";
import type { HaEndpoint } from "./ha-endpoint";
import { errorOfRefusal } from "./ha-starting";
import { HaTimeoutError } from "./ha-timeout.error";
import { HaTokenGate } from "./ha-token-gate";
import { HaUnreachableError } from "./ha-unreachable.error";
import {
  HA_ANSWER_MAX_BYTES,
  HA_COMMAND,
  HA_ENDPOINT,
  HA_FLOW_ANSWER_MAX_BYTES,
  HA_MESSAGE,
  HA_RECONNECT_DELAY_MS,
  HA_REQUEST_TIMEOUT_MS,
  HA_UNKNOWN_ERROR_CODE,
} from "./ha.constants";
import type { HaEvent } from "./ha.types";

/**
 * HA writes the id first in every answer and event (`{"id":12,"type":"result",…}`), so the head
 * of a message too large to parse still names whose it is.
 */
const MESSAGE_HEAD = /^\s*\{\s*"id"\s*:\s*(\d+)/;
/** The type follows the id: a late answer (`"result"`) is no change in HA, an event may be one. */
const ANSWER_HEAD = /^\s*\{\s*"id"\s*:\s*\d+\s*,\s*"type"\s*:\s*"result"/;
const MESSAGE_HEAD_LENGTH = 64;
/** Message ids whose dropped messages were logged; a flood of them must not fill the log. */
const MAX_LOGGED_TOO_LARGE = 100;
/** Logged for a message without a readable id. */
const UNKNOWN_SENDER = "unknown";

export type {
  HaCallOptions,
  HaEventHandler,
  HaSnapshotOptions,
  HaSubscribeOptions,
} from "./ha-connection.types";

/**
 * One shared WebSocket connection to Home Assistant, used by every module.
 *
 * - Commands: `call()` connects lazily and resolves with the command's result.
 * - Events: `subscribe()` listens to an event type. Subscriptions survive disconnects: the next
 *   connection (a command's, else its own after a few seconds) subscribes again before all else.
 *
 * Uses the WebSocket built into Node 22+, so no extra package is needed.
 */
@Injectable()
export class HaConnectionService implements OnModuleDestroy {
  private readonly logger = new Logger(HaConnectionService.name);
  private readonly pending = new Map<number, PendingRequest>();
  /** One-shot listeners of `snapshot()`, by the id of their subscription command. */
  private readonly snapshotWaiters = new Map<number, SnapshotWaiter>();
  /** Senders of dropped messages already logged, by message id (see MAX_LOGGED_TOO_LARGE). */
  private readonly loggedTooLarge = new Set<string>();
  /** Events are matched by their type, so the ids of the subscriptions do not matter. */
  private readonly handlersByEventType = new Map<string, HaEventHandler[]>();
  /** Called after a drop once every subscription is back (HA restarted, or was not up at start). */
  private readonly restoredHandlers: (() => void)[] = [];
  /** Called for each too large event dropped unread (see `onEventDropped`). */
  private readonly droppedHandlers: (() => void)[] = [];
  private socket: WebSocket | null = null;
  private connection: Promise<void> | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  /** HA has lost the subscriptions (a drop, or one failed): the next connection sends them again. */
  private isResubscribeDue = false;
  private isShuttingDown = false;
  private nextId = 1;

  /** @param tokenGate - Shared with HaRestService; after a refused token HA is left alone a while. */
  constructor(
    @Inject(HA_ENDPOINT) private readonly endpoint: HaEndpoint,
    private readonly tokenGate = new HaTokenGate(false),
  ) {}

  /**
   * Sends one command and resolves with its `result`.
   * HA's WebSocket API is untyped, so the caller declares the shape it expects for this command.
   */
  async call<TResult>({
    type,
    payload = {},
    maxAnswerBytes = HA_ANSWER_MAX_BYTES,
  }: HaCallOptions): Promise<TResult> {
    await this.ensureConnected();

    const result = await this.request({ id: this.nextId++, type, payload, maxAnswerBytes });

    return result as TResult;
  }

  /**
   * For subscription commands that send their data as the first event (e.g.
   * `trigger_platforms/subscribe`): subscribes, resolves with that first event, then unsubscribes.
   */
  async snapshot<TEvent>({ type, payload = {} }: HaSnapshotOptions): Promise<TEvent> {
    await this.ensureConnected();

    const id = this.nextId++;
    const firstEvent = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.snapshotWaiters.delete(id);
        reject(new HaTimeoutError(`the data of "${type}"`));
      }, HA_REQUEST_TIMEOUT_MS);

      this.snapshotWaiters.set(id, {
        type,
        deliver: (event) => {
          clearTimeout(timer);
          resolve(event);
        },
        fail: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
    });
    // Its timer may run out while the request below still waits for HA; nothing awaits it yet
    // then, and Node would end the app on the unhandled rejection. Only marks it as handled: the
    // `await firstEvent` below still throws.
    firstEvent.catch(() => undefined);

    try {
      await this.request({ id, type, payload, maxAnswerBytes: HA_ANSWER_MAX_BYTES });
    } catch (error) {
      this.snapshotWaiters.delete(id);
      throw error;
    }

    try {
      return (await firstEvent) as TEvent;
    } finally {
      // Only the first answer is needed (or none came that could be read); later updates would
      // just pile up.
      void this.call({ type: HA_COMMAND.unsubscribeEvents, payload: { subscription: id } }).catch(
        () => undefined,
      );
    }
  }

  /**
   * Sends one command with a given id and resolves with its `result`.
   *
   * @throws BadRequestException `VALIDATION_FAILED` before sending, when a text holds half a
   *   character pair: HA reads it as invalid JSON and drops the whole connection.
   */
  private request({
    id,
    type,
    payload,
    maxAnswerBytes,
  }: {
    id: number;
    type: string;
    payload: Record<string, unknown>;
    maxAnswerBytes: number;
  }): Promise<unknown> {
    requireWholeCharacters(payload);

    return new Promise<unknown>((resolve, reject) => {
      const timeoutError = new HaTimeoutError(`the command "${type}"`);
      const timer = setTimeout(
        () => this.failRequest({ id, error: timeoutError }),
        HA_REQUEST_TIMEOUT_MS,
      );

      this.pending.set(id, { type, maxAnswerBytes, resolve, reject, timer });
      this.send({ id, type, ...payload });
    });
  }

  /** Calls `handler` for every event of this type, also after reconnects. */
  subscribe({ eventType, handler }: HaSubscribeOptions): void {
    const handlers = this.handlersByEventType.get(eventType) ?? [];
    this.handlersByEventType.set(eventType, [...handlers, handler]);

    // HA needs one subscription per event type; further handlers share it. When they are lost, it
    // goes with the others.
    if (handlers.length === 0 && !this.isResubscribeDue) void this.sendSubscription(eventType);
  }

  /**
   * Calls `handler` each time the connection is back after a drop and every subscription is sent
   * again: after HA restarted, or when HA was not reachable while HomeAce Studio started. Events of
   * the time in between are lost, so whoever keeps state reads it again here.
   */
  onRestored(handler: () => void): void {
    this.restoredHandlers.push(handler);
  }

  /**
   * Calls `handler` each time an event too large to read is dropped: it is never parsed, so
   * nobody knows whether it changed something shown. A late answer nobody waits for any more
   * does not count.
   */
  onEventDropped(handler: () => void): void {
    this.droppedHandlers.push(handler);
  }

  onModuleDestroy(): void {
    this.isShuttingDown = true;

    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);

    this.socket?.close();
  }

  /** Async, so a closed token gate rejects and never throws inside the reconnect timer. */
  private async ensureConnected(): Promise<void> {
    this.tokenGate.assertOpen();
    this.connection ??= this.connect();
    await this.connection;
  }

  private async connect(): Promise<void> {
    try {
      await this.openSocket();
    } catch (error) {
      // Forget the failed attempt so the next command tries again.
      this.connection = null;
      throw error;
    }
    this.resubscribeAll();
  }

  /** Resolves once HA has accepted the token. */
  private openSocket(): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(this.endpoint.websocketUrl);
      this.socket = socket;

      socket.addEventListener("message", (event) => {
        this.handleMessage({ raw: String(event.data), onLoggedIn: resolve, onLoginFailed: reject });
      });
      socket.addEventListener("error", () => {
        reject(
          new HaUnreachableError(`Cannot reach Home Assistant at ${this.endpoint.websocketUrl}`),
        );
      });
      socket.addEventListener("close", () => {
        // After a successful login this reject is a no-op; it only matters if HA hangs up during login.
        reject(new HaUnreachableError("Home Assistant closed the connection during login"));
        this.handleClose();
      });
    });
  }

  private handleMessage({
    raw,
    onLoggedIn,
    onLoginFailed,
  }: {
    raw: string;
    onLoggedIn: () => void;
    onLoginFailed: (error: Error) => void;
  }): void {
    if (this.dropIfTooLarge(raw)) return;

    const message = JSON.parse(raw) as HaMessage;

    switch (message.type) {
      case HA_MESSAGE.authRequired:
        this.send({ type: HA_MESSAGE.auth, access_token: this.endpoint.token });
        return;
      case HA_MESSAGE.authOk:
        this.logger.log(`Connected to Home Assistant ${message.ha_version ?? ""}`.trim());
        onLoggedIn();
        return;
      case HA_MESSAGE.authInvalid:
        this.tokenGate.refused(message.message ?? HA_MESSAGE.authInvalid);
        onLoginFailed(new Error(`Home Assistant rejected the token: ${message.message ?? ""}`));
        return;
      case HA_MESSAGE.result:
        this.settleRequest(message);
        return;
      case HA_MESSAGE.event:
        this.routeEvent(message);
        return;
    }
  }

  /**
   * Drops a message larger than its request reads, before `JSON.parse` takes several times its size
   * in memory: the request it answers fails with HaAnswerTooLargeError, the connection stays. A
   * too large event of a subscription reaches no handler; it is logged once per subscription and
   * reported through `onEventDropped` (live updates show it in the top bar).
   *
   * @returns Whether the message was dropped.
   */
  private dropIfTooLarge(raw: string): boolean {
    // One UTF-16 unit takes at most 3 bytes in UTF-8: short messages (nearly all) skip the count
    if (raw.length <= HA_FLOW_ANSWER_MAX_BYTES / 3) return false;

    const bytes = Buffer.byteLength(raw, "utf8");
    if (bytes <= HA_FLOW_ANSWER_MAX_BYTES) return false;

    const idText = MESSAGE_HEAD.exec(raw.slice(0, MESSAGE_HEAD_LENGTH))?.[1];
    const id = idText === undefined ? undefined : Number(idText);
    const request = id === undefined ? undefined : this.pending.get(id);
    const waiter = id === undefined ? undefined : this.snapshotWaiters.get(id);
    const maxBytes = request?.maxAnswerBytes ?? HA_ANSWER_MAX_BYTES;

    if (bytes <= maxBytes) return false;

    if (request && id !== undefined) {
      const error = new HaAnswerTooLargeError({ what: `the command "${request.type}"`, maxBytes });
      this.logger.warn(error.message);
      this.failRequest({ id, error });
      return true;
    }

    if (waiter && id !== undefined) {
      this.snapshotWaiters.delete(id);
      const error = new HaAnswerTooLargeError({ what: `the data of "${waiter.type}"`, maxBytes });
      this.logger.warn(error.message);
      waiter.fail(error);
      return true;
    }

    this.logDroppedOnce({ sender: idText ?? UNKNOWN_SENDER, bytes });
    // An event, or a message whose head names nothing: maybe a change the UI missed
    if (!ANSWER_HEAD.test(raw.slice(0, MESSAGE_HEAD_LENGTH))) {
      for (const handler of this.droppedHandlers) handler();
    }
    return true;
  }

  private logDroppedOnce({ sender, bytes }: { sender: string; bytes: number }): void {
    if (this.loggedTooLarge.has(sender) || this.loggedTooLarge.size >= MAX_LOGGED_TOO_LARGE) return;

    this.loggedTooLarge.add(sender);
    this.logger.warn(
      `Dropped a message of ${bytes} bytes from Home Assistant (id ${sender}), more than ` +
        `${HA_ANSWER_MAX_BYTES} bytes; logged once per id`,
    );
  }

  /** Snapshot answers go to their waiter; everything else to the event type subscribers. */
  private routeEvent(message: HaMessage): void {
    const waiter = message.id === undefined ? undefined : this.snapshotWaiters.get(message.id);

    if (waiter && message.id !== undefined) {
      this.snapshotWaiters.delete(message.id);
      waiter.deliver(message.event);
      return;
    }

    this.dispatchEvent(message.event);
  }

  private dispatchEvent(event: HaEvent | undefined): void {
    if (!event) return;

    const handlers = this.handlersByEventType.get(event.event_type) ?? [];

    handlers.forEach((handler) => {
      // One failing listener must not stop the others or break the connection.
      try {
        handler(event);
      } catch (error) {
        this.logger.error(`Handler for "${event.event_type}" failed`, error);
      }
    });
  }

  /** On failure all subscriptions are sent again (`scheduleReconnect`). */
  private async sendSubscription(eventType: string): Promise<void> {
    try {
      await this.call({ type: HA_COMMAND.subscribeEvents, payload: { event_type: eventType } });
    } catch (error) {
      this.logger.warn(`Subscribing to "${eventType}" failed: ${String(error)}`);
      this.scheduleReconnect();
    }
  }

  /** The subscriptions are lost: the next connection sends them, a timer makes one if none comes. */
  private scheduleReconnect(): void {
    if (this.isShuttingDown || this.handlersByEventType.size === 0) return;
    this.isResubscribeDue = true;
    if (this.reconnectTimer) return;

    // After a refused token not before the wait is over (ha-token-gate.ts)
    this.reconnectTimer = setTimeout(
      () => {
        this.reconnectTimer = null;
        void this.ensureConnected().then(
          () => this.resubscribeAll(),
          () => this.scheduleReconnect(),
        );
      },
      Math.max(HA_RECONNECT_DELAY_MS, this.tokenGate.waitMs()),
    );
  }

  /**
   * Sends every subscription again when they are lost, all at once and before anything else on the
   * connection: HA handles a connection's messages in order, so a command that reconnected (before
   * the timer did) is heard, e.g. the start of a run (Session 126, finding 3; docs/api.md).
   */
  private resubscribeAll(): void {
    if (!this.isResubscribeDue) return;
    this.isResubscribeDue = false;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;

    const answers = [...this.handlersByEventType.keys()].map((eventType) =>
      this.request({
        id: this.nextId++,
        type: HA_COMMAND.subscribeEvents,
        payload: { event_type: eventType },
        maxAnswerBytes: HA_ANSWER_MAX_BYTES,
      }),
    );
    void Promise.all(answers).then(
      () => {
        this.logger.log("Event subscriptions restored");
        for (const handler of this.restoredHandlers) handler();
      },
      (error: unknown) => {
        this.logger.warn(`Subscribing again failed: ${String(error)}`);
        this.scheduleReconnect();
      },
    );
  }

  private settleRequest(message: HaMessage): void {
    const request = message.id === undefined ? undefined : this.pending.get(message.id);

    if (!request || message.id === undefined) return;

    clearTimeout(request.timer);
    this.pending.delete(message.id);

    if (message.success) {
      request.resolve(message.result);
      return;
    }

    const code = message.error?.code ?? HA_UNKNOWN_ERROR_CODE;
    const error = new HaCommandError(code, message.error?.message ?? code);
    const askConfig = (): Promise<unknown> => this.call({ type: HA_COMMAND.getConfig });
    // "Unknown command" may only mean that HA is still starting: then it is "not reachable"
    void errorOfRefusal({ error, type: request.type, askConfig }).then(request.reject, () =>
      request.reject(error),
    );
  }

  private failRequest({ id, error }: { id: number; error: Error }): void {
    const request = this.pending.get(id);

    if (!request) return;

    clearTimeout(request.timer);
    this.pending.delete(id);
    request.reject(error);
  }

  private handleClose(): void {
    const wasConnected = this.connection !== null;
    this.socket = null;
    this.connection = null;

    const openRequestIds = [...this.pending.keys()];
    openRequestIds.forEach((id) =>
      this.failRequest({ id, error: new HaUnreachableError("Home Assistant disconnected") }),
    );

    if (wasConnected && !this.isShuttingDown) {
      this.logger.warn("Connection to Home Assistant closed; reconnecting");
    }

    this.scheduleReconnect();
  }

  private send(payload: Record<string, unknown>): void {
    if (!this.socket) throw new HaUnreachableError("Not connected to Home Assistant");
    this.socket.send(JSON.stringify(payload));
  }
}
