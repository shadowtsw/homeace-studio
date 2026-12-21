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
