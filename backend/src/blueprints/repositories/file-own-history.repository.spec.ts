import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { addOwnVersion } from "../own/own-history";
import { FileOwnHistoryRepository } from "./own-history.repository";

const RECIPE = { name: "Bad komplett" } as Recipe;
const keyOf = (path: string) => ({ domain: "automation" as const, path });

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "own-history-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function addVersion(repository: FileOwnHistoryRepository, path: string): Promise<void> {
  await repository.update({
    ...keyOf(path),
    change: (history) => addOwnVersion({ history, recipe: RECIPE, note: "", at: "x" }),
  });
}

describe("FileOwnHistoryRepository", () => {
  it("lists a small index of every history and keeps it in step with changes", async () => {
    await addVersion(new FileOwnHistoryRepository(dir), "homeace/a.yaml");
    const repository = new FileOwnHistoryRepository(dir);

    expect(await repository.list("automation")).toEqual([
      {
        domain: "automation",
        path: "homeace/a.yaml",
        name: "Bad komplett",
        versions: [{ number: 1 }],
      },
    ]);
    await addVersion(repository, "homeace/a.yaml");
    await addVersion(repository, "homeace/b.yaml");
    await repository.remove(keyOf("homeace/b.yaml"));

    const listed = await repository.list("automation");
    expect(listed.map((item) => [item.path, item.versions.length])).toEqual([
      ["homeace/a.yaml", 2],
    ]);
    expect(await repository.list("script")).toEqual([]);
    expect(await repository.read(keyOf("homeace/a.yaml"))).toMatchObject({
      versions: [{ recipe: RECIPE }, { recipe: RECIPE }],
    });
  });

  it("lists nothing while the folder does not exist yet", async () => {
    expect(await new FileOwnHistoryRepository(join(dir, "missing")).list("automation")).toEqual([]);
  });
});
