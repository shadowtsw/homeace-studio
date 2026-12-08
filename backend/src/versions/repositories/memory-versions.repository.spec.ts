import type { Version, VersionRef } from "../versions.model";
import { MemoryVersionsRepository } from "./memory-versions.repository";

function ref(key: string): VersionRef {
  return { kind: "automation", key, entityId: `automation.${key}` };
}

async function addHistory({
  repository,
  key,
  deletedAt,
}: {
  repository: MemoryVersionsRepository;
  key: string;
  deletedAt?: string;
}): Promise<void> {
  await repository.update({
    ref: ref(key),
    change: (history) => ({
      ...history,
      ...(deletedAt ? { deleted: { at: deletedAt, where: "homeace", name: key } } : {}),
    }),
  });
}

/** A version whose config is about `size` characters long as JSON. */
function version({ id, size, name }: { id: string; size: number; name?: string }): Version {
  return {
    id,
    at: `2026-12-08T10:00:${id.padStart(2, "0")}.000Z`,
    source: "homeace",
    config: { alias: "x".repeat(size) },
    ...(name ? { name } : {}),
  };
}

async function addVersions({
  repository,
  key,
  versions,
  deletedAt,
}: {
  repository: MemoryVersionsRepository;
  key: string;
  versions: Version[];
  deletedAt?: string;
}): Promise<string[]> {
  const history = await repository.update({
    ref: ref(key),
    change: (old) => ({
      ...old,
      versions: [...old.versions, ...versions],
      ...(deletedAt ? { deleted: { at: deletedAt, where: "homeace", name: key } } : {}),
    }),
  });
  return history.versions.map(({ id }) => id);
}

async function keys(repository: MemoryVersionsRepository): Promise<string[]> {
  return (await repository.listKeys()).map(({ key }) => key).sort();
}

describe("MemoryVersionsRepository", () => {
  it("keeps everything without a limit", async () => {
    const repository = new MemoryVersionsRepository();
    for (const key of ["a", "b", "c"])
      await addHistory({ repository, key, deletedAt: "2026-12-01" });

    expect(await keys(repository)).toEqual(["a", "b", "c"]);
  });

  it("pushes out the entry longest in the trash when a new one comes beyond the limit", async () => {
    const repository = new MemoryVersionsRepository({ maxHistories: 3 });
    await addHistory({ repository, key: "live" });
    await addHistory({ repository, key: "newer", deletedAt: "2026-12-05T10:00:00.000Z" });
    await addHistory({ repository, key: "older", deletedAt: "2026-12-01T10:00:00.000Z" });

    await addHistory({ repository, key: "new" });

    expect(await keys(repository)).toEqual(["live", "new", "newer"]);
  });

  it("never pushes out entries outside the trash", async () => {
    const repository = new MemoryVersionsRepository({ maxHistories: 2 });
    await addHistory({ repository, key: "a" });
    await addHistory({ repository, key: "b" });

    await addHistory({ repository, key: "c" });

    expect(await keys(repository)).toEqual(["a", "b", "c"]);
  });

  describe("size limit (the demo)", () => {
    it("drops the entries longest in the trash first", async () => {
      const repository = new MemoryVersionsRepository({ maxJsonLength: 2_500 });
      await addVersions({
        repository,
        key: "old",
        versions: [version({ id: "1", size: 1_000 })],
        deletedAt: "2026-12-01T10:00:00.000Z",
      });
      await addVersions({ repository, key: "live", versions: [version({ id: "2", size: 1_000 })] });

      await addVersions({ repository, key: "new", versions: [version({ id: "3", size: 1_000 })] });

      expect(await keys(repository)).toEqual(["live", "new"]);
    });

    it("then drops the oldest unnamed versions of the saved entry and keeps its newest", async () => {
      const repository = new MemoryVersionsRepository({ maxJsonLength: 2_500 });
      await addVersions({
        repository,
        key: "a",
        versions: [
          version({ id: "1", size: 600, name: "stable" }),
          version({ id: "2", size: 600 }),
          version({ id: "3", size: 600 }),
        ],
      });

      const kept = await addVersions({
        repository,
        key: "a",
        versions: [version({ id: "4", size: 600 })],
      });

      expect(kept).toEqual(["1", "3", "4"]);
      expect((await repository.read({ kind: "automation", key: "a" }))?.versions).toHaveLength(3);
    });

    it("never drops the newest version, even when it alone is too large", async () => {
      const repository = new MemoryVersionsRepository({ maxJsonLength: 500 });

      const kept = await addVersions({
        repository,
        key: "a",
        versions: [version({ id: "1", size: 400 }), version({ id: "2", size: 800 })],
      });

      expect(kept).toEqual(["2"]);
    });

    it("leaves other entries outside the trash alone", async () => {
      const repository = new MemoryVersionsRepository({ maxJsonLength: 2_000 });
      await addVersions({ repository, key: "live", versions: [version({ id: "1", size: 1_200 })] });

      await addVersions({ repository, key: "new", versions: [version({ id: "2", size: 1_200 })] });

      expect(await keys(repository)).toEqual(["live", "new"]);
    });
  });
});
