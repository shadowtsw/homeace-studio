import { describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

import { useBlockedReason } from "../useBlockedReason";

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
