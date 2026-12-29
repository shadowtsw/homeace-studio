import { matchesHaPattern } from "./textPattern";

/**
 * Runs a text helper's pattern away from the page: it is a foreign regular expression, and one can
 * run for minutes. The page ends this process after a time limit (`textPatternGate.ts`).
 *
 * The app's TypeScript setup knows the window, not a worker, so the worker's two functions are
 * described here by hand.
 */
type WorkerScope = {
  addEventListener(type: "message", listener: (event: MessageEvent<unknown>) => void): void;
  postMessage(message: unknown): void;
};

const workerScope = globalThis as unknown as WorkerScope;

workerScope.addEventListener("message", (event) => {
  workerScope.postMessage(matchesHaPattern(event.data as { pattern: string; text: string }));
});
// "Loaded": the time limit of a check must not count the loading of this file
workerScope.postMessage("ready");
