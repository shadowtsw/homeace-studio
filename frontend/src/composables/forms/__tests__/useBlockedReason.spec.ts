import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

import { BRIEF_REASON_MS, useBlockedReason } from "../useBlockedReason";

describe("useBlockedReason (0.17.0, Fund 19)", () => {
  it("runs the action while nothing blocks it, and shows nothing", () => {
    const action = vi.fn<() => void>();
    const blocked = useBlockedReason(() => null);

    blocked.run(action);

    expect(action).toHaveBeenCalledTimes(1);
    expect(blocked.isBlocked.value).toBe(false);
    expect(blocked.shown.value).toBeNull();
  });

  it("does nothing when blocked; the reason shows only after the click", () => {
    const action = vi.fn<() => void>();
    const blocked = useBlockedReason(() => "Wird von 1 Automation benutzt");

    expect(blocked.isBlocked.value).toBe(true);
    expect(blocked.reason.value).toBe("Wird von 1 Automation benutzt");
    expect(blocked.shown.value).toBeNull();

    blocked.run(action);

    expect(action).not.toHaveBeenCalled();
    expect(blocked.shown.value).toBe("Wird von 1 Automation benutzt");
  });

  it("forgets the shown reason when the block ends, so the next block asks again", async () => {
    const reason = ref<string | null>("Wartet, bis das Verschieben fertig ist");
    const action = vi.fn<() => void>();
    const blocked = useBlockedReason(reason);
    blocked.run(action);

    reason.value = null;
    await nextTick();
    expect(blocked.shown.value).toBeNull();
    blocked.run(action);
    expect(action).toHaveBeenCalledTimes(1);

    reason.value = "Wartet, bis das Verschieben fertig ist";
    await nextTick();
    expect(blocked.shown.value).toBeNull();
  });

  it("takes an empty text as no reason", () => {
    expect(useBlockedReason(() => "").isBlocked.value).toBe(false);
  });
});

describe("useBlockedReason for a block that may end within a blink (Fund 145)", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const WAITING = "Wird noch mit Home Assistant abgeglichen.";
  function clicked() {
    const reason = ref<string | null>(WAITING);
    const of = ref("light.lamp");
    const action = vi.fn<() => void>();
    const blocked = useBlockedReason(reason, { briefBlockOf: of });
    blocked.run(action);
    return { reason, of, action, blocked };
  }

  it("keeps the reason of a click readable, though the block has ended, and runs nothing", async () => {
    const { reason, action, blocked } = clicked();
    reason.value = null;
    await nextTick();

    expect(blocked.isBlocked.value).toBe(false);
    expect(blocked.shown.value).toBe(WAITING);
    vi.advanceTimersByTime(BRIEF_REASON_MS - 1);
    expect(blocked.shown.value).toBe(WAITING);
    vi.advanceTimersByTime(1);
    expect(blocked.shown.value).toBeNull();
    expect(action).not.toHaveBeenCalled();
  });

  it("goes at once with the next click, which works", async () => {
    const { reason, action, blocked } = clicked();
    reason.value = null;
    await nextTick();
    blocked.run(action);

    expect(action).toHaveBeenCalledTimes(1);
    expect(blocked.shown.value).toBeNull();
  });

  it("stays as long as the block when that takes longer, and then goes with it", async () => {
    const { reason, blocked } = clicked();
    vi.advanceTimersByTime(3 * BRIEF_REASON_MS);
    expect(blocked.shown.value).toBe(WAITING);

    reason.value = null;
    await nextTick();
    expect(blocked.shown.value).toBeNull();
  });

  it("does not follow to another entry", async () => {
    const { reason, of, blocked } = clicked();
    of.value = "light.other";
    reason.value = null;
    await nextTick();

    expect(blocked.shown.value).toBeNull();
  });
});
