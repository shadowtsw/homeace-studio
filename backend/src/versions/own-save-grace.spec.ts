import { OWN_SAVE_GRACE_MS, OwnSaveGrace } from "./own-save-grace";
import type { VersionRef } from "./versions.model";

const T0 = Date.UTC(2026, 11, 24, 12, 0);
const FLUR: VersionRef = { kind: "automation", key: "1700", entityId: "automation.flur" };
const SAVED = { id: "1700", alias: "Flur", brightness: 60 };
const CHANGED_IN_HA = { id: "1700", alias: "Flur", brightness: 20 };

function setUp() {
  const clock = { now: T0 };
  return { clock, grace: new OwnSaveGrace(() => clock.now) };
}

describe("OwnSaveGrace", () => {
  it("lasts 15 s after a write that went through", async () => {
    const { clock, grace } = setUp();

    await grace.during(FLUR, () => Promise.resolve());

    expect(grace.covers(FLUR, SAVED)).toBe(true);
    clock.now = T0 + OWN_SAVE_GRACE_MS;
    expect(grace.covers(FLUR, SAVED)).toBe(false);
  });

  it("a write that fails ends the grace it started and keeps the one before", async () => {
    const { clock, grace } = setUp();
    const refused = () => Promise.reject(new Error("NUMBER_NOT_EXACT"));

    await expect(grace.during(FLUR, refused)).rejects.toThrow();
    expect(grace.covers(FLUR, SAVED)).toBe(false);

    grace.start(FLUR);
    clock.now = T0 + 10_000;
    await expect(grace.during(FLUR, refused)).rejects.toThrow();
    expect(grace.covers(FLUR, SAVED)).toBe(true);
    clock.now = T0 + OWN_SAVE_GRACE_MS;
    expect(grace.covers(FLUR, SAVED)).toBe(false);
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

    expect(grace.covers(FLUR, SAVED)).toBe(true);
  });

  // Session 218 Fund 4: a change in HA's editor 5 s after the save is not HomeAce's
  it("once the stored config is read back, it covers only that config", () => {
    const { grace } = setUp();

    const write = grace.start(FLUR);
    expect(grace.covers(FLUR, CHANGED_IN_HA)).toBe(true);

    grace.keepSaved({ ref: FLUR, write, saved: SAVED });
    expect(grace.covers(FLUR, { brightness: 60, alias: "Flur", id: "1700" })).toBe(true);
    expect(grace.covers(FLUR, CHANGED_IN_HA)).toBe(false);
  });

  it("what an older write read back leaves the grace of a newer write alone", () => {
    const { grace } = setUp();

    const older = grace.start(FLUR);
    grace.start(FLUR);
    grace.keepSaved({ ref: FLUR, write: older, saved: SAVED });

    expect(grace.covers(FLUR, CHANGED_IN_HA)).toBe(true);
  });

  // Session 218 Fund 5: a compare read HA, then HomeAce wrote
  it("tells whether a write started after a mark; a write that failed does not count", async () => {
    const { grace } = setUp();
    const mark = grace.mark();

    await expect(grace.during(FLUR, () => Promise.reject(new Error("no")))).rejects.toThrow();
    expect(grace.startedSince(FLUR, mark)).toBe(false);

    grace.start(FLUR);
    expect(grace.startedSince(FLUR, mark)).toBe(true);
    expect(grace.startedSince(FLUR, grace.mark())).toBe(false);
    expect(grace.startedSince({ kind: "script", key: "1700" }, mark)).toBe(false);
  });

  // Session 247 Fund 1: dropping a read no version holds would lose it
  it("drops a read after a write only when a version holds it already", () => {
    const { grace } = setUp();
    const mark = grace.mark();
    const base = { id: "v1", at: new Date(T0).toISOString(), source: "base" as const };
    const versions = [{ ...base, config: SAVED }];

    expect(grace.dropsRead({ ref: FLUR, mark, read: SAVED, versions })).toBe(false);
    grace.start(FLUR);
    expect(grace.dropsRead({ ref: FLUR, mark, read: SAVED, versions })).toBe(true);
    expect(grace.dropsRead({ ref: FLUR, mark, read: CHANGED_IN_HA, versions })).toBe(false);
  });
});
