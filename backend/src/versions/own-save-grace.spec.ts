import { OWN_SAVE_GRACE_MS, OwnSaveGrace } from "./own-save-grace";
import type { VersionRef } from "./versions.model";

const T0 = Date.UTC(2026, 11, 24, 12, 0);
const FLUR: VersionRef = { kind: "automation", key: "1700", entityId: "automation.flur" };

function setUp() {
  const clock = { now: T0 };
  return { clock, grace: new OwnSaveGrace(() => clock.now) };
}

describe("OwnSaveGrace", () => {
  it("lasts 15 s after a write that went through", async () => {
    const { clock, grace } = setUp();

    await grace.during(FLUR, () => Promise.resolve());

    expect(grace.isActive(FLUR)).toBe(true);
    clock.now = T0 + OWN_SAVE_GRACE_MS;
    expect(grace.isActive(FLUR)).toBe(false);
  });

  it("a write that fails ends the grace it started and keeps the one before", async () => {
    const { clock, grace } = setUp();
    const refused = () => Promise.reject(new Error("NUMBER_NOT_EXACT"));

    await expect(grace.during(FLUR, refused)).rejects.toThrow();
    expect(grace.isActive(FLUR)).toBe(false);

    grace.start(FLUR);
    clock.now = T0 + 10_000;
    await expect(grace.during(FLUR, refused)).rejects.toThrow();
    expect(grace.isActive(FLUR)).toBe(true);
    clock.now = T0 + OWN_SAVE_GRACE_MS;
    expect(grace.isActive(FLUR)).toBe(false);
  });

  // Two tabs bring back two versions at once: B starts its grace while A is still writing
  it("a failing write leaves a newer grace another write started meanwhile", async () => {
    const { clock, grace } = setUp();
    const fail: { now?: (error: Error) => void } = {};
    const first = grace.during(FLUR, () => new Promise((_, reject) => (fail.now = reject)));

    clock.now = T0 + 1_000;
    await grace.during(FLUR, () => Promise.resolve());
    fail.now?.(new Error("HA said no"));
    await expect(first).rejects.toThrow();

    expect(grace.isActive(FLUR)).toBe(true);
  });
});
