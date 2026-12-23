import type { HaEvent } from "./ha.types";

/** One message on HA's WebSocket, in either direction. */
export type HaMessage = {
  type: string;
  id?: number;
  success?: boolean;
  result?: unknown;
  error?: { code?: string; message?: string };
  event?: HaEvent;
  ha_version?: string;
  message?: string;
};

/** A command sent to HA that waits for its result. */
export type PendingRequest = {
  type: string;
  maxAnswerBytes: number;
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
};

/** A subscription of `snapshot()` that waits for its first event. */
export type SnapshotWaiter = {
  type: string;
  deliver: (event: unknown) => void;
  fail: (error: Error) => void;
};

export type HaEventHandler = (event: HaEvent) => void;

export type HaCallOptions = {
  type: string;
  payload?: Record<string, unknown>;
  /**
   * Larger answers are dropped unparsed and the call fails with HaAnswerTooLargeError
   * (HA_ANSWER_MAX_BYTES when omitted; HA_FLOW_ANSWER_MAX_BYTES for one flow or blueprint).
   */
  maxAnswerBytes?: number;
};

export type HaSnapshotOptions = {
  type: string;
  payload?: Record<string, unknown>;
};

export type HaSubscribeOptions = {
  eventType: string;
  handler: HaEventHandler;
};
