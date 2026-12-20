import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ignoreFinding, type CheckupFinding } from "@/services/checkupService";
import { BUSY_KEY, useBusyStore } from "@/stores/busyStore";
import { useCheckupStore } from "@/stores/checkupStore";

vi.mock("@/services/checkupService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/checkupService")>();

  return {
    ...actual,
    ignoreFinding: vi.fn<() => Promise<void>>(),
  };
});

const KEY = "stale:automation.a";

function finding(key: string): CheckupFinding {
  return { key, kind: "stale", entityId: "automation.a" } as CheckupFinding;
}

describe("checkupStore.ignore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(ignoreFinding).mockReset();
  });

  it("marks the finding as waiting until HA answered, whoever asked (card or banner)", async () => {
    const checkup = useCheckupStore();
    const busy = useBusyStore();
    checkup.findings = [finding(KEY), finding("stale:automation.b")];
    let arrive: () => void = () => undefined;
    vi.mocked(ignoreFinding).mockReturnValue(new Promise((done) => (arrive = done)));

    const done = checkup.ignore(KEY);
    expect(busy.isBusy(BUSY_KEY.ignoreFinding(KEY))).toBe(true);
    expect(busy.isBusy(BUSY_KEY.ignoreFinding("stale:automation.b"))).toBe(false);
    expect(checkup.findings).toHaveLength(2);

    arrive();
    await done;
    expect(busy.isBusy(BUSY_KEY.ignoreFinding(KEY))).toBe(false);
    expect(checkup.findings.map((item) => item.key)).toEqual(["stale:automation.b"]);
    expect(checkup.ignoredCount).toBe(1);
  });

  it("keeps the finding and frees the button when it did not work", async () => {
    const checkup = useCheckupStore();
    checkup.findings = [finding(KEY)];
    vi.mocked(ignoreFinding).mockRejectedValue(new Error("no"));

    await expect(checkup.ignore(KEY)).rejects.toThrow("no");

    expect(useBusyStore().isBusy(BUSY_KEY.ignoreFinding(KEY))).toBe(false);
    expect(checkup.findings).toHaveLength(1);
    expect(checkup.ignoredCount).toBe(0);
  });
});
