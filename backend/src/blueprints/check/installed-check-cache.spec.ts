import { GATE_PROBLEM } from "../../core/blueprints/import/blueprintFormat";
import type { BlueprintCheck } from "./blueprint-check";
import { InstalledCheckCache } from "./installed-check-cache";

const REFUSED: BlueprintCheck = { isOk: false, problems: [{ code: "notBlueprint", path: "" }] };
const TIMED_OUT: BlueprintCheck = {
  isOk: false,
  problems: [{ code: GATE_PROBLEM.timeout, path: "" }],
};

function treeOf(name: string): Record<string, unknown> {
  return { blueprint: { name, domain: "automation" }, actions: [{ delay: 1 }] };
}

describe("InstalledCheckCache", () => {
  it("checks an unchanged file only once", async () => {
    const cache = new InstalledCheckCache();
    const run = jest.fn(() => Promise.resolve(REFUSED));
    const ref = { domain: "automation" as const, path: "a/b.yaml" };

    await cache.check({ ...ref, tree: treeOf("A"), run });
    const again = await cache.check({ ...ref, tree: treeOf("A"), run });

    expect(run).toHaveBeenCalledTimes(1);
    expect(again).toBe(REFUSED);
  });

  it("always checks a changed file in full", async () => {
    const cache = new InstalledCheckCache();
    const run = jest.fn(() => Promise.resolve(REFUSED));
    const ref = { domain: "automation" as const, path: "a/b.yaml" };

    await cache.check({ ...ref, tree: treeOf("A"), run });
    await cache.check({ ...ref, tree: treeOf("B"), run });

    expect(run).toHaveBeenCalledTimes(2);
  });

  it("lets a second request wait for the check already running", async () => {
    const cache = new InstalledCheckCache();
    let finish: (check: BlueprintCheck) => void = () => undefined;
    const run = jest.fn(
      () =>
        new Promise<BlueprintCheck>((resolve) => {
          finish = resolve;
        }),
    );
    const ref = { domain: "automation" as const, path: "a/b.yaml" };

    const first = cache.check({ ...ref, tree: treeOf("A"), run });
    const second = cache.check({ ...ref, tree: treeOf("A"), run });
    finish(REFUSED);

    await expect(Promise.all([first, second])).resolves.toEqual([REFUSED, REFUSED]);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("checks again after a time limit, which says something about the moment, not the file", async () => {
    const cache = new InstalledCheckCache();
    const run = jest.fn(() => Promise.resolve(TIMED_OUT));
    const ref = { domain: "automation" as const, path: "a/b.yaml" };

    await cache.check({ ...ref, tree: treeOf("A"), run });
    await cache.check({ ...ref, tree: treeOf("A"), run });

    expect(run).toHaveBeenCalledTimes(2);
  });

  it("keeps no answer when the check fails, the next request tries again", async () => {
    const cache = new InstalledCheckCache();
    const run = jest
      .fn<Promise<BlueprintCheck>, []>()
      .mockRejectedValueOnce(new Error("busy"))
      .mockResolvedValue(REFUSED);
    const ref = { domain: "automation" as const, path: "a/b.yaml" };

    await expect(cache.check({ ...ref, tree: treeOf("A"), run })).rejects.toThrow("busy");
    await expect(cache.check({ ...ref, tree: treeOf("A"), run })).resolves.toBe(REFUSED);
  });

  it("forgets the file used longest ago beyond its number", async () => {
    const cache = new InstalledCheckCache(2);
    const run = jest.fn(() => Promise.resolve(REFUSED));
    const tree = treeOf("A");

    await cache.check({ domain: "automation", path: "a/1.yaml", tree, run });
    await cache.check({ domain: "automation", path: "a/2.yaml", tree, run });
    await cache.check({ domain: "automation", path: "a/1.yaml", tree, run });
    await cache.check({ domain: "automation", path: "a/3.yaml", tree, run });
    await cache.check({ domain: "automation", path: "a/1.yaml", tree, run });
    await cache.check({ domain: "automation", path: "a/2.yaml", tree, run });

    // 1, 2, 3 checked; 1 kept (used again), 2 dropped for 3 and checked again
    expect(run).toHaveBeenCalledTimes(4);
  });

  it("keeps nothing larger than its whole size", async () => {
    const cache = new InstalledCheckCache(10, 10);
    const run = jest.fn(() => Promise.resolve(REFUSED));
    const ref = { domain: "script" as const, path: "a/b.yaml" };

    await cache.check({ ...ref, tree: treeOf("A"), run });
    await cache.check({ ...ref, tree: treeOf("A"), run });

    expect(run).toHaveBeenCalledTimes(2);
  });
});
