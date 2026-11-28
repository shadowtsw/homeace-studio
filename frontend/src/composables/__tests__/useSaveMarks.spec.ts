import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SAVED_MARK_MS, useSaveMarks } from "@/composables/useSaveMarks";

describe("useSaveMarks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows saving, then ✓ for a moment, at the field that saved", async () => {
    const marks = useSaveMarks();
    let finish!: () => void;
    const saving = marks.track("low", () => new Promise<void>((resolve) => (finish = resolve)));

    expect(marks.markOf("low")).toBe("saving");
    expect(marks.markOf("rest")).toBe("idle");

    finish();
    await saving;
    expect(marks.markOf("low")).toBe("saved");

    vi.advanceTimersByTime(SAVED_MARK_MS);
    expect(marks.markOf("low")).toBe("idle");
  });

  it("clears the mark on an error and passes the error on", async () => {
    const marks = useSaveMarks();

    await expect(marks.track("rest", () => Promise.reject(new Error("no")))).rejects.toThrow("no");

    expect(marks.markOf("rest")).toBe("idle");
  });

  it("moves the mark to the newest save", async () => {
    const marks = useSaveMarks();
    let finishFirst!: () => void;
    const first = marks.track("low", () => new Promise<void>((resolve) => (finishFirst = resolve)));
    const second = marks.track("rest", () => Promise.resolve());

    await second;
    finishFirst();
    await first;

    expect(marks.markOf("low")).toBe("idle");
    expect(marks.markOf("rest")).toBe("saved");
  });
});
