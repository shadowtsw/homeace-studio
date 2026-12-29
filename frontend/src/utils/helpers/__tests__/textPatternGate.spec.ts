import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AskableWorker } from "@/utils/worker/askWorker";

import { createPatternGate, PATTERN_TIME_LIMIT_MS } from "../textPatternGate";

type Fake = AskableWorker & { terminate: ReturnType<typeof vi.fn<() => void>> };

/** Workers that load at once and answer what `replies` says; undefined keeps silent. */
function workers(replies: Record<string, unknown>) {
  const started: Fake[] = [];
  const start = (): AskableWorker => {
    const worker: Fake = {
      onmessage: null,
      onerror: null,
      postMessage(message) {
        const { text } = message as { text: string };
        if (replies[text] === undefined) return;
        queueMicrotask(() => worker.onmessage?.({ data: replies[text] } as MessageEvent));
      },
      terminate: vi.fn<() => void>(),
    };
    queueMicrotask(() => worker.onmessage?.({ data: "ready" } as MessageEvent));
    started.push(worker);
    return worker;
  };
  return { started, start };
}

const ask = (text: string) => ({ pattern: "p", text });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createPatternGate", () => {
  it("keeps one worker for checks that answer", async () => {
    const { started, start } = workers({ yes: true, no: false, odd: null });
    const gate = createPatternGate(start);
    await expect(gate.check(ask("yes"))).resolves.toBe("matches");
    await expect(gate.check(ask("no"))).resolves.toBe("differs");
    await expect(gate.check(ask("odd"))).resolves.toBe("unreadable");
    expect(started).toHaveLength(1);

    gate.close();
    expect(started[0]!.terminate).toHaveBeenCalled();
  });

  it("ends a worker that takes too long and starts a new one next time", async () => {
    const { started, start } = workers({ yes: true });
    const gate = createPatternGate(start);
    const slow = gate.check(ask("hangs"));
    await vi.advanceTimersByTimeAsync(PATTERN_TIME_LIMIT_MS);
    await expect(slow).resolves.toBe("unchecked");
    expect(started[0]!.terminate).toHaveBeenCalled();
    await expect(gate.check(ask("yes"))).resolves.toBe("matches");
    expect(started).toHaveLength(2);
  });

  it("counts the latest text only and ends the busy worker", async () => {
    const { started, start } = workers({ yes: true });
    const gate = createPatternGate(start);
    const overtaken = gate.check(ask("hangs"));
    await vi.advanceTimersByTimeAsync(0);
    const latest = gate.check(ask("yes"));
    await expect(latest).resolves.toBe("matches");
    expect(started[0]!.terminate).toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(PATTERN_TIME_LIMIT_MS);
    await expect(overtaken).resolves.toBeNull();
    expect(started[1]!.terminate).not.toHaveBeenCalled();
  });

  it("knows nothing when no worker starts", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const gate = createPatternGate(() => {
      throw new Error("blocked");
    });
    await expect(gate.check(ask("yes"))).resolves.toBe("unchecked");
    vi.mocked(console.error).mockRestore();
  });
});
