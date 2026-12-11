import {
  MAX_FLOWS_WITH_OWN_SAVES,
  MAX_OWN_SAVES_PER_FLOW,
  OWN_SAVE_WINDOW_MS,
  OwnSaves,
  sameConfig,
} from "./own-saves";

const v = (n: number) => ({ alias: "A", n });

describe("sameConfig", () => {
  it("ignores the order of keys, not the order of lists", () => {
    expect(sameConfig({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true);
    expect(sameConfig({ list: [1, 2] }, { list: [2, 1] })).toBe(false);
    expect(sameConfig({ a: 1 }, { a: "1" })).toBe(false);
  });
});

describe("OwnSaves", () => {
  it("knows nothing about a flow HomeAce never saved", () => {
    const saves = new OwnSaves();

    expect(saves.isStillLoading({ entityId: "a", base: v(1), current: v(0), now: 0 })).toBe(false);
  });

  it("keeps a chain going while each save follows within the window", () => {
    const saves = new OwnSaves();
    const step = OWN_SAVE_WINDOW_MS - 1;
    saves.record({ entityId: "a", before: v(0), saved: v(1), now: 0 });
    saves.record({ entityId: "a", before: v(0), saved: v(2), now: step });
    saves.record({ entityId: "a", before: v(1), saved: v(3), now: 2 * step });

    // The config before the chain still counts, the first save has left the window
    const at = 2 * step + 1;
    expect(saves.isStillLoading({ entityId: "a", base: v(3), current: v(0), now: at })).toBe(true);
    expect(saves.isStillLoading({ entityId: "a", base: v(3), current: v(2), now: at })).toBe(true);
    expect(saves.isStillLoading({ entityId: "a", base: v(3), current: v(1), now: at })).toBe(false);
  });

  it("keeps at most a few saves per flow", () => {
    const saves = new OwnSaves();
    for (let i = 1; i <= MAX_OWN_SAVES_PER_FLOW + 1; i++) {
      saves.record({ entityId: "a", before: v(0), saved: v(i), now: i });
    }
    const last = v(MAX_OWN_SAVES_PER_FLOW + 1);

    expect(saves.isStillLoading({ entityId: "a", base: last, current: v(1), now: 100 })).toBe(
      false,
    );
    expect(saves.isStillLoading({ entityId: "a", base: last, current: v(2), now: 100 })).toBe(true);
  });

  it("keeps a bounded number of flows; the one saved longest ago goes first", () => {
    const saves = new OwnSaves();
    for (let i = 0; i <= MAX_FLOWS_WITH_OWN_SAVES; i++) {
      saves.record({ entityId: `f${i}`, before: v(0), saved: v(1), now: 0 });
    }

    expect(saves.isStillLoading({ entityId: "f0", base: v(1), current: v(0), now: 1 })).toBe(false);
    expect(saves.isStillLoading({ entityId: "f1", base: v(1), current: v(0), now: 1 })).toBe(true);
  });
});
