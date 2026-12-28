import { beforeEach, describe, expect, it, vi } from "vitest";

import { DETAIL_CACHE_MAX_AGE_MS } from "@/constants/detailCache";

import { createDetailCache, type DetailCache } from "../detailCache";

const FLUR = { entityId: "automation.flur", registryId: "r-flur" };
const BAD = { entityId: "automation.bad", registryId: "r-bad" };
const flow = (name: string) => ({ config: { alias: name } });

let now = 0;
let cache: DetailCache;
const onDifference = vi.fn<(what: { kind: string; entityId: string }) => void>();

function newCache(limits: Partial<Parameters<typeof createDetailCache>[0]> = {}): DetailCache {
  const next = createDetailCache({ now: () => now, onDifference, ...limits });
  next.setTrusted(true);
  return next;
}

/** Asks and answers at once. */
function answer(
  kind: "flow" | "dependencies" | "runs" | "versions",
  ref = FLUR,
  value = flow("A"),
) {
  return cache.keep(cache.ask(kind, ref), value);
}

beforeEach(() => {
  now = 1_000;
  onDifference.mockReset();
  cache = newCache();
});

describe("detailCache: remembering", () => {
  it("hands an answer back, fresh", () => {
    const value = flow("A");
    answer("flow", FLUR, value);

    expect(cache.recall("flow", FLUR)).toEqual({ answer: value, isFresh: true });
    expect(cache.recall("runs", FLUR)).toBeNull();
    expect(cache.recall("flow", BAD)).toBeNull();
  });

  it("gives the same object for the same state, so nothing on the page redraws", () => {
    const first = answer("flow", FLUR, flow("A"));
    const second = answer("flow", FLUR, flow("A"));
    const third = answer("flow", FLUR, flow("B"));

    expect(second).toBe(first);
    expect(third).not.toBe(first);
    expect(cache.recall("flow", FLUR)?.answer).toBe(third);
  });

  it("knows an entry by HA's own ID: another one with its entity ID gets nothing (Fund 132)", () => {
    answer("flow", FLUR);

    expect(cache.recall("flow", { entityId: FLUR.entityId, registryId: "r-other" })).toBeNull();
  });

  it("does not hand out an answer for a new entity ID: the old one stands in it", () => {
    answer("flow", FLUR);

    expect(cache.recall("flow", { ...FLUR, entityId: "automation.flur_neu" })).toBeNull();
  });

  it("without HA's own ID the entity ID has to do", () => {
    const yaml = { entityId: "automation.yaml" };
    answer("flow", yaml as typeof FLUR);

    expect(cache.recall("flow", yaml)).not.toBeNull();
  });

  it("an answer asked for earlier never replaces a later one", () => {
    const early = cache.ask("flow", FLUR);
    const late = cache.ask("flow", FLUR);
    const newest = cache.keep(late, flow("new"));
    cache.keep(early, flow("old"));

    expect(cache.recall("flow", FLUR)?.answer).toBe(newest);
  });
});

describe("detailCache: what makes an answer stale", () => {
  beforeEach(() => {
    for (const ref of [FLUR, BAD])
      for (const kind of ["flow", "dependencies", "runs", "versions"] as const) answer(kind, ref);
  });
  const fresh = (ref = FLUR) =>
    (["flow", "dependencies", "runs", "versions"] as const).filter(
      (kind) => cache.recall(kind, ref)?.isFresh,
    );

  it("everything", () => {
    cache.markStale();

    expect(fresh()).toEqual([]);
    expect(fresh(BAD)).toEqual([]);
    expect(cache.recall("flow", FLUR)).not.toBeNull();
  });

  it("one kind of some entries", () => {
    cache.markStale({ kinds: ["runs"], entityIds: [FLUR.entityId] });

    expect(fresh()).toEqual(["flow", "dependencies", "versions"]);
    expect(fresh(BAD)).toEqual(["flow", "dependencies", "runs", "versions"]);
  });

  it("one kind of all entries", () => {
    cache.markStale({ kinds: ["dependencies"] });

    expect(fresh()).toEqual(["flow", "runs", "versions"]);
    expect(fresh(BAD)).toEqual(["flow", "runs", "versions"]);
  });

  it("a message while an answer is on its way makes that answer stale, too (U63)", () => {
    const asked = cache.ask("flow", FLUR);
    cache.markStale({ entityIds: [FLUR.entityId] });
    cache.keep(asked, flow("B"));

    expect(cache.recall("flow", FLUR)?.isFresh).toBe(false);
    answer("flow", FLUR, flow("B"));
    expect(cache.recall("flow", FLUR)?.isFresh).toBe(true);
  });

  it("the same before anything was remembered of the entry", () => {
    const other = { entityId: "script.neu", registryId: "r-neu" };
    const asked = cache.ask("flow", other);
    cache.markStale({ entityIds: [other.entityId] });
    cache.keep(asked, flow("B"));

    expect(cache.recall("flow", other)?.isFresh).toBe(false);
  });

  it("without a live connection nothing is fresh, and nothing becomes it (U58)", () => {
    cache.setTrusted(false);
    expect(fresh()).toEqual([]);

    answer("flow");
    expect(fresh()).toEqual([]);

    // Asked while nobody heard HA: a change may have been missed since
    const asked = cache.ask("flow", FLUR);
    cache.setTrusted(true);
    cache.keep(asked, flow("A"));
    expect(fresh()).toEqual([]);

    answer("flow");
    expect(fresh()).toEqual(["flow"]);
  });

  it("very many named entries count as all of them for what is on its way: never too fresh", () => {
    const asked = cache.ask("flow", FLUR);
    cache.markStale({ entityIds: Array.from({ length: 5_000 }, (_, i) => `light.l${i}`) });
    cache.keep(asked, flow("A"));

    expect(fresh()).toEqual(["dependencies", "runs", "versions"]);
  });
});

describe("detailCache: differences nobody announced", () => {
  it("counts a fresh answer HA has otherwise now, and shows HA's", () => {
    answer("flow", FLUR, flow("A"));
    answer("flow", FLUR, flow("B"));

    expect(onDifference).toHaveBeenCalledExactlyOnceWith({
      kind: "flow",
      entityId: FLUR.entityId,
    });
    expect(cache.recall("flow", FLUR)?.answer).toEqual(flow("B"));
  });

  it("a stale one may be different", () => {
    answer("flow", FLUR, flow("A"));
    cache.markStale();
    answer("flow", FLUR, flow("B"));

    expect(onDifference).not.toHaveBeenCalled();
  });

  it("HomeAce's own save is no difference and is fresh", () => {
    answer("flow", FLUR, flow("A"));
    const saved = flow("B");
    cache.put("flow", FLUR, saved);

    expect(cache.recall("flow", FLUR)).toEqual({ answer: saved, isFresh: true });
    expect(onDifference).not.toHaveBeenCalled();
  });

  it("an answer asked for before HomeAce's own save does not replace it", () => {
    const asked = cache.ask("flow", FLUR);
    cache.put("flow", FLUR, flow("saved"));
    cache.keep(asked, flow("before"));

    expect(cache.recall("flow", FLUR)?.answer).toEqual(flow("saved"));
  });
});

describe("detailCache: forgetting", () => {
  it("an entry goes whole, whichever of its IDs is named", () => {
    answer("flow");
    answer("runs");
    cache.forget([{ entityId: "automation.flur_neu", registryId: FLUR.registryId }]);

    expect(cache.recall("flow", FLUR)).toBeNull();
    expect(cache.recall("runs", FLUR)).toBeNull();
  });

  it("whoever has the entity ID goes, too", () => {
    answer("flow");
    cache.forget([{ entityId: FLUR.entityId, registryId: "r-other" }]);

    expect(cache.recall("flow", FLUR)).toBeNull();
  });

  it("some kinds only", () => {
    answer("flow");
    answer("versions");
    cache.forget([FLUR], ["flow"]);

    expect(cache.recall("flow", FLUR)).toBeNull();
    expect(cache.recall("versions", FLUR)).not.toBeNull();
  });

  it("an answer still on its way is not remembered any more, but shown (U61)", () => {
    const asked = cache.ask("flow", FLUR);
    cache.forget([FLUR]);
    const value = flow("A");

    expect(cache.keep(asked, value)).toBe(value);
    expect(cache.recall("flow", FLUR)).toBeNull();
  });

  it("clear empties everything, also what is on its way", () => {
    answer("flow", BAD);
    const asked = cache.ask("flow", FLUR);
    cache.clear();
    cache.keep(asked, flow("A"));

    expect(cache.recall("flow", FLUR)).toBeNull();
    expect(cache.recall("flow", BAD)).toBeNull();
    expect(cache.size()).toBe(0);
  });
});

describe("detailCache: 60 minutes", () => {
  it("shows nothing nobody used for that long, and throws it away", () => {
    answer("flow");
    now += DETAIL_CACHE_MAX_AGE_MS - 1;
    expect(cache.recall("flow", FLUR)).not.toBeNull();

    now += DETAIL_CACHE_MAX_AGE_MS;
    expect(cache.recall("flow", FLUR)).toBeNull();
    expect(cache.size()).toBe(0);
  });

  it("every use starts the hour again; a message or an answer is none", () => {
    answer("flow");
    now += DETAIL_CACHE_MAX_AGE_MS - 1;
    cache.touch(FLUR);
    now += DETAIL_CACHE_MAX_AGE_MS - 1;
    expect(cache.isExpired(FLUR)).toBe(false);

    answer("flow");
    cache.markStale();
    now += 1;
    expect(cache.isExpired(FLUR)).toBe(true);
  });

  it("a clock set back counts as too old, not as young for ever", () => {
    answer("flow");
    now -= DETAIL_CACHE_MAX_AGE_MS;

    expect(cache.recall("flow", FLUR)).toBeNull();
  });

  it("sweeping drops only what is too old, never an entry with unsaved edits", () => {
    answer("flow", FLUR);
    answer("flow", BAD);
    cache.protect({ pinned: [FLUR.entityId], open: [] });
    now += DETAIL_CACHE_MAX_AGE_MS;
    cache.sweep();

    expect(cache.size()).toBe(1);
    expect(cache.recall("flow", FLUR)).not.toBeNull();
    expect(cache.recall("flow", BAD)).toBeNull();
  });
});

describe("detailCache: limits", () => {
  const refAt = (index: number) => ({ entityId: `automation.a${index}`, registryId: `r${index}` });
  function fill(count: number): void {
    for (let index = 0; index < count; index++) {
      now += 1;
      answer("flow", refAt(index), flow(`${index}`));
    }
  }
  const kept = (count: number): number[] =>
    Array.from({ length: count }, (_, index) => index).filter((index) => cache.has(refAt(index)));

  it("the one nobody used for longest goes first", () => {
    cache = newCache({ maxEntries: 3 });
    fill(3);
    now += 1;
    cache.touch(refAt(0));
    fillOne(3);

    expect(kept(4)).toEqual([0, 2, 3]);
  });

  it("open tabs go late, entries with unsaved edits last", () => {
    cache = newCache({ maxEntries: 3 });
    cache.protect({ pinned: [refAt(0).entityId], open: [refAt(1).entityId] });
    fill(5);

    expect(kept(5)).toEqual([0, 1, 4]);
  });

  it("the one just answered stays, even if all others are protected", () => {
    cache = newCache({ maxEntries: 2 });
    cache.protect({ pinned: [refAt(0).entityId], open: [refAt(1).entityId] });
    fill(3);

    expect(kept(3)).toEqual([0, 2]);
  });

  it("a huge answer is shown but not remembered, and the one before it is gone", () => {
    cache = newCache({ maxAnswer: 100 });
    answer("flow", FLUR, flow("small"));
    const huge = flow("x".repeat(200));

    expect(answer("flow", FLUR, huge)).toBe(huge);
    expect(cache.recall("flow", FLUR)).toBeNull();
  });

  it("all together stay below their limit", () => {
    cache = newCache({ maxTotal: 900 });
    for (let index = 0; index < 5; index++) {
      now += 1;
      answer("flow", refAt(index), flow("x".repeat(300)));
    }

    expect(kept(5)).toEqual([3, 4]);
  });

  it("zero entries switch it off: every answer stays its own object", () => {
    cache = newCache({ maxEntries: 0 });
    const first = answer("flow", FLUR, flow("A"));
    const second = answer("flow", FLUR, flow("A"));

    expect(second).not.toBe(first);
    expect(cache.recall("flow", FLUR)).toBeNull();
    expect(cache.size()).toBe(0);
  });

  function fillOne(index: number): void {
    now += 1;
    answer("flow", refAt(index), flow(`${index}`));
  }
});
