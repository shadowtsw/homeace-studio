import { MemoryOwnHistoryRepository } from "./memory-own-history.repository";

const keyOf = (path: string) => ({ domain: "automation" as const, path });

async function touch(repository: MemoryOwnHistoryRepository, path: string): Promise<void> {
  await repository.update({ ...keyOf(path), change: (history) => history });
}

describe("MemoryOwnHistoryRepository", () => {
  it("keeps every history without a limit", async () => {
    const repository = new MemoryOwnHistoryRepository();
    for (const path of ["a.yaml", "b.yaml", "c.yaml"]) await touch(repository, path);

    expect(await repository.list("automation")).toHaveLength(3);
  });

  it("drops the history changed longest ago beyond the limit, never the one just changed", async () => {
    const repository = new MemoryOwnHistoryRepository(2);
    await touch(repository, "a.yaml");
    await touch(repository, "b.yaml");
    await touch(repository, "a.yaml");

    await touch(repository, "c.yaml");

    expect(await repository.read(keyOf("b.yaml"))).toBeNull();
    expect(await repository.read(keyOf("a.yaml"))).not.toBeNull();
    expect(await repository.read(keyOf("c.yaml"))).not.toBeNull();
  });
});
