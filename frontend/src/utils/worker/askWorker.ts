/** The part of a Worker that is used, so tests can hand in their own. */
export type AskableWorker = {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: unknown): void;
  terminate(): void;
};

export type WorkerAnswer =
  | { state: "answered"; data: unknown }
  /** No answer within the time limit; the worker may hang for good. */
  | { state: "tooSlow" }
  | { state: "broken"; error: unknown };

/**
 * One question to a worker of one's own, with a time limit. Ending the worker is the caller's job.
 *
 * @param message - Left out to wait for a message the worker sends by itself.
 */
export function askWorker({
  worker,
  message,
  timeLimitMs,
}: {
  worker: AskableWorker;
  message?: unknown;
  timeLimitMs: number;
}): Promise<WorkerAnswer> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => finish({ state: "tooSlow" }), timeLimitMs);

    function finish(answer: WorkerAnswer): void {
      clearTimeout(timer);
      resolve(answer);
    }

    worker.onmessage = (event) => finish({ state: "answered", data: event.data });
    worker.onerror = (event) => {
      event.preventDefault();
      finish({ state: "broken", error: event });
    };
    if (message === undefined) return;

    try {
      worker.postMessage(message);
    } catch (error) {
      finish({ state: "broken", error });
    }
  });
}
