import { extname, join } from "node:path";
import { Worker } from "node:worker_threads";

import { GATE_PROBLEM } from "../../core/blueprints/blueprintFormat";
import type { BlueprintCheck, BlueprintCheckRequest } from "./blueprint-check";

/** Limits of one check; the largest of 626 real blueprints (701 KB) needs well under a second. */
export const CHECK_LIMITS = {
  timeoutMs: 8_000,
  /** Heap of the worker; a file that grows past it (anchors, deep nesting) ends the worker. */
  maxOldGenerationSizeMb: 128,
  maxYoungGenerationSizeMb: 16,
  stackSizeMb: 4,
} as const;

export type WorkerFailure = "timeout" | "memory" | "crash";

export type RunInWorkerOptions = {
  request: BlueprintCheckRequest;
  timeoutMs?: number;
  /** Called once when the worker did not answer, for the log. */
  onFailure?: (failure: WorkerFailure, error?: unknown) => void;
};

const WORKER_FILE = "blueprint-check.worker";
const OUT_OF_MEMORY = "ERR_WORKER_OUT_OF_MEMORY";

/**
 * Runs the blueprint check in its own worker thread with a time limit and a memory limit, so a
 * hostile file can neither block the app nor take its memory: the worker is ended, the file refused.
 */
export function runCheckInWorker({
  request,
  timeoutMs = CHECK_LIMITS.timeoutMs,
  onFailure,
}: RunInWorkerOptions): Promise<BlueprintCheck> {
  const extension = extname(__filename);
  // Tests run the TypeScript sources; the built app runs the compiled worker next to this file
  const execArgv = extension === ".ts" ? ["--require", "ts-node/register/transpile-only"] : [];

  return new Promise((resolve) => {
    let isDone = false;
    const worker = new Worker(join(__dirname, WORKER_FILE + extension), {
      workerData: request,
      execArgv,
      resourceLimits: {
        maxOldGenerationSizeMb: CHECK_LIMITS.maxOldGenerationSizeMb,
        maxYoungGenerationSizeMb: CHECK_LIMITS.maxYoungGenerationSizeMb,
        stackSizeMb: CHECK_LIMITS.stackSizeMb,
      },
    });

    const finish = (result: BlueprintCheck): void => {
      if (isDone) return;
      isDone = true;
      clearTimeout(timer);
      void worker.terminate();
      resolve(result);
    };
    const fail = (failure: WorkerFailure, error?: unknown): void => {
      if (isDone) return;
      onFailure?.(failure, error);
      const code = failure === "crash" ? GATE_PROBLEM.unreadable : GATE_PROBLEM.timeout;
      finish({ isOk: false, problems: [{ code, path: "" }] });
    };

    const timer = setTimeout(() => fail("timeout"), timeoutMs);
    worker.once("message", (result: BlueprintCheck) => finish(result));
    worker.once("error", (error: Error & { code?: string }) =>
      fail(error.code === OUT_OF_MEMORY ? "memory" : "crash", error),
    );
    worker.once("exit", () => fail("crash"));
  });
}
