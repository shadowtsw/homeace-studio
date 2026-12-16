import type { HaEvent } from "./ha.types";

/** What `HaConnectionService` reads from one WebSocket message of HA. */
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

/** A command sent to HA that waits for its answer. */
export type PendingRequest = {
  type: string;
  maxAnswerBytes: number;
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
};

/** A one-shot listener of `snapshot()`, waiting for the first event of its subscription. */
export type SnapshotWaiter = {
  type: string;
  deliver: (event: unknown) => void;
  fail: (error: Error) => void;
};
