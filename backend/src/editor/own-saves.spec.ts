import {
  MAX_FLOWS_WITH_OWN_SAVES,
  MAX_OWN_SAVES_PER_FLOW,
  OWN_SAVE_WINDOW_MS,
  OwnSaves,
} from "./own-saves";

const v = (n: number) => ({ alias: "A", n });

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

  it("no longer counts the config before the chain once HA showed a save (0.17.0, Session 27)", () => {
    const saves = new OwnSaves();
    saves.record({ entityId: "a", before: v(0), saved: v(1), now: 0 });
    saves.noteShown({ entityId: "a", shown: v(0), now: 1 });

    // Still loading: HA showing the old config is fine
    expect(saves.isStillLoading({ entityId: "a", base: v(1), current: v(0), now: 2 })).toBe(true);

    saves.noteShown({ entityId: "a", shown: v(1), now: 3 });

    // HA loaded the save; set back to the old config afterwards is a change in HA
    expect(saves.isStillLoading({ entityId: "a", base: v(1), current: v(0), now: 4 })).toBe(false);
  });

  it("a save after HA loaded the chain still allows HA showing a save before it (0.17.0, Session 27)", () => {
    const saves = new OwnSaves();
    saves.record({ entityId: "a", before: v(0), saved: v(1), now: 0 });
    saves.noteShown({ entityId: "a", shown: v(1), now: 1 });
    saves.record({ entityId: "a", before: v(1), saved: v(2), now: 2 });

    expect(saves.isStillLoading({ entityId: "a", base: v(2), current: v(1), now: 3 })).toBe(true);
    expect(saves.isStillLoading({ entityId: "a", base: v(2), current: v(0), now: 3 })).toBe(false);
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
