import type { Recipe } from "../../core/blueprints/recipe";
import {
  MAX_OWN_VERSIONS,
  addOwnVersion,
  emptyOwnHistory,
  latestVersion,
  versionOfPath,
  withCopy,
  withoutCopy,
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
});
