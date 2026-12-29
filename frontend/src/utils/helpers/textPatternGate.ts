/**
 * The only way the app runs a text helper's pattern: in a Web Worker with a time limit, never in
 * the page itself, also not when the worker cannot start. One worker serves the checks of one form;
 * a new check ends one that is still busy, so nothing piles up.
 */

import { askWorker, type AskableWorker } from "@/utils/worker/askWorker";

export type PatternVerdict =
  | "matches"
  | "differs"
  /** The browser cannot read the pattern the way HA does. */
  | "unreadable"
  /** Too slow, or no worker: nothing is known about the text. */
  | "unchecked";

/** An honest pattern answers in milliseconds. */
export const PATTERN_TIME_LIMIT_MS = 250;
/** For loading the worker's file, also over a slow connection. */
export const PATTERN_LOAD_LIMIT_MS = 10_000;

type Running = { worker: AskableWorker; isReady: Promise<boolean>; isBusy: boolean };

function startWorker(): AskableWorker {
  return new Worker(new URL("./textPattern.worker.ts", import.meta.url), { type: "module" });
}

function verdictOf(answer: unknown): PatternVerdict {
  if (answer === true) return "matches";
  if (answer === false) return "differs";
  return answer === null ? "unreadable" : "unchecked";
}

export function createPatternGate(startGateWorker: () => AskableWorker = startWorker) {
  let running: Running | null = null;
  let turn = 0;

  function end(ended: Running | null = running): void {
    ended?.worker.terminate();
    if (running === ended) running = null;
  }

  function start(): Running | null {
    try {
      const worker = startGateWorker();
      const isReady = askWorker({ worker, timeLimitMs: PATTERN_LOAD_LIMIT_MS }).then(
        (answer) => answer.state === "answered",
      );
      return { worker, isReady, isBusy: false };
    } catch {
      console.error("The pattern check could not start");
      return null;
    }
  }

  /** Whatever is still being checked no longer matters. */
  function cancel(): void {
    turn += 1;
    if (running?.isBusy) end();
  }

  /** @returns The verdict, or null when a later check or `close` overtook this one. */
  async function check(question: {
    pattern: string;
    text: string;
  }): Promise<PatternVerdict | null> {
    cancel();
    const mine = turn;
    running ??= start();
    const used = running;
    if (!used) return "unchecked";

    const isReady = await used.isReady;
    if (!isReady) end(used);
    if (mine !== turn) return null;
    if (!isReady) return "unchecked";

    used.isBusy = true;
    const answer = await askWorker({
      worker: used.worker,
      message: question,
      timeLimitMs: PATTERN_TIME_LIMIT_MS,
    });
    used.isBusy = false;
    // A worker that did not answer may hang: the next check gets a new one
    if (answer.state !== "answered") end(used);
    if (mine !== turn) return null;

    return answer.state === "answered" ? verdictOf(answer.data) : "unchecked";
  }

  return {
    check,
    cancel,
    close: (): void => {
      turn += 1;
      end();
    },
  };
}
