import type { VersionRef } from "../versions.model";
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
    const repository = new MemoryVersionsRepository(3);
    await addHistory({ repository, key: "live" });
    await addHistory({ repository, key: "newer", deletedAt: "2026-12-05T10:00:00.000Z" });
    await addHistory({ repository, key: "older", deletedAt: "2026-12-01T10:00:00.000Z" });

    await addHistory({ repository, key: "new" });

    expect(await keys(repository)).toEqual(["live", "new", "newer"]);
  });

  it("never pushes out entries outside the trash", async () => {
    const repository = new MemoryVersionsRepository(2);
    await addHistory({ repository, key: "a" });
    await addHistory({ repository, key: "b" });

    await addHistory({ repository, key: "c" });

    expect(await keys(repository)).toEqual(["a", "b", "c"]);
  });
});
