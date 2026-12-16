import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";

import { Logger } from "@nestjs/common";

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

  it("skips an unreadable file in the list, names it in the log and leaves it as it is", async () => {
    // Review 16.12., finding 6: an empty file (power loss) made GET /api/blueprints answer 500
    await addVersion(new FileOwnHistoryRepository(dir), "homeace/a.yaml");
    const [good] = await readdir(dir);
    const broken = {
      empty: Buffer.alloc(0),
      notGzip: Buffer.from("{"),
      notHistory: await promisify(gzip)("{}"),
    };
    const names = Object.keys(broken).map(
      (name) => `automation-${Buffer.from(`homeace/${name}.yaml`).toString("base64url")}.json.gz`,
    );
    await Promise.all(
      Object.values(broken).map((bytes, index) => writeFile(join(dir, names[index] ?? ""), bytes)),
    );
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const listed = await new FileOwnHistoryRepository(dir).list("automation");

    expect(listed.map((item) => item.path)).toEqual(["homeace/a.yaml"]);
    expect(warn).toHaveBeenCalledTimes(3);
    expect(warn.mock.calls.map(([text]) => String(text))).toEqual(
      expect.arrayContaining([expect.stringContaining("automation homeace/empty.yaml")]),
    );
    for (const [index, bytes] of Object.values(broken).entries()) {
      expect(await readFile(join(dir, names[index] ?? ""))).toEqual(bytes);
    }
    expect(await readdir(dir)).toEqual(expect.arrayContaining([good, ...names]));
    warn.mockRestore();
  });

  it("lists nothing while the folder does not exist yet", async () => {
    expect(await new FileOwnHistoryRepository(join(dir, "missing")).list("automation")).toEqual([]);
  });
});
