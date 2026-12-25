import type { Recipe } from "../../core/blueprints/recipe/recipe";
import {
  MAX_OWN_VERSIONS,
  OWN_VERSION_SOURCE,
  addOwnVersion,
  addOwnVersionWithin,
  emptyOwnHistory,
  latestVersion,
  versionOfPath,
  withCopy,
  withoutCopy,
  withoutVersions,
  type OwnHistory,
} from "./own-history";

const RECIPE = { name: "Bad komplett" } as Recipe;
const PATH = "homeace/bad_komplett.yaml";
const COPY = "homeace/bad_komplett_v2.yaml";

function historyWith(count: number): OwnHistory {
  let history = emptyOwnHistory({ domain: "automation", path: PATH });
  for (let index = 0; index < count; index += 1) {
    history = addOwnVersion({ history, recipe: RECIPE, note: `v${index + 1}`, at: "2026-12-07" });
  }
  return history;
}

describe("own blueprint history", () => {
  it("numbers versions and tells which file holds which", () => {
    const history = withCopy({ history: historyWith(3), number: 2, copyPath: COPY });

    expect(history.versions.map((version) => version.number)).toEqual([1, 2, 3]);
    expect(versionOfPath(history, PATH)?.number).toBe(3);
    expect(versionOfPath(history, COPY)?.number).toBe(2);
    expect(versionOfPath(history, "homeace/other.yaml")).toBeNull();
  });

  it("knows no time for a file seen first or changed outside, only for a save here (Fund 119)", () => {
    const at = "2026-12-25T12:51:00.000Z";
    const base = { recipe: RECIPE, note: "", at };
    const first = addOwnVersion({ ...base, history: historyWith(0), isTimeUnknown: true });
    const outside = addOwnVersion({ ...base, history: first, source: OWN_VERSION_SOURCE.outside });
    const saved = addOwnVersion({ ...base, history: outside, note: "Neu" });

    expect(saved.versions.map((item) => [item.number, item.at, item.isTimeUnknown])).toEqual([
      [1, at, true],
      [2, at, true],
      [3, at, undefined],
    ]);
  });

  it("drops the oldest versions over the limit, never one with a frozen copy", () => {
    const frozen = withCopy({ history: historyWith(MAX_OWN_VERSIONS), number: 1, copyPath: COPY });

    const history = addOwnVersion({ history: frozen, recipe: RECIPE, note: "", at: "x" });

    expect(history.versions).toHaveLength(MAX_OWN_VERSIONS);
    expect(history.versions[0]).toMatchObject({ number: 1, copyPath: COPY });
    expect(history.versions[1]?.number).toBe(3);
    expect(latestVersion(history)?.number).toBe(MAX_OWN_VERSIONS + 1);
  });

  it("keeps a version in the list when its copy is removed, and never reuses its number", () => {
    const history = withoutCopy({
      history: withCopy({ history: historyWith(2), number: 1, copyPath: COPY }),
      copyPath: COPY,
    });

    expect(history.versions[0]).not.toHaveProperty("copyPath");
    expect(
      addOwnVersion({ history, recipe: RECIPE, note: "", at: "x" }).versions.at(-1)?.number,
    ).toBe(3);
  });

  it("keeps all versions within the size: the oldest without a copy drop first, never the last two", () => {
    const history = withCopy({ history: historyWith(4), number: 1, copyPath: COPY });
    const one = JSON.stringify(history.versions[1]).length + 1;
    // Room for half a version more: one has to go
    const maxLength = JSON.stringify(history).length + Math.round(one / 2);

    const within = addOwnVersionWithin({ history, recipe: RECIPE, note: "", at: "x", maxLength });

    expect(within.dropped).toEqual([2]);
    expect(within.history.versions.map((version) => version.number)).toEqual([1, 3, 4, 5]);
    expect(within.history.isTrimmedForSize).toBe(true);
    const tiny = addOwnVersionWithin({ history, recipe: RECIPE, note: "", at: "x", maxLength: 1 });
    expect(tiny.history.versions.map((version) => version.number)).toEqual([1, 4, 5]);
    expect(
      addOwnVersionWithin({ history, recipe: RECIPE, note: "", at: "x", maxLength: 1e9 }).dropped,
    ).toEqual([]);
  });

  it("drops exactly the announced versions, never the newest or one with a copy", () => {
    const history = withCopy({ history: historyWith(4), number: 1, copyPath: COPY });

    const trimmed = withoutVersions({ history, numbers: [1, 2, 4] });

    expect(trimmed.versions.map((version) => version.number)).toEqual([1, 3, 4]);
    expect(trimmed.isTrimmedForSize).toBe(true);
    expect(withoutVersions({ history, numbers: [] })).toBe(history);
  });
});
