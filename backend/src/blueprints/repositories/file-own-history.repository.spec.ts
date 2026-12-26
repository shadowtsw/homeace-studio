import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";

import { Logger } from "@nestjs/common";

import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { addOwnVersion } from "../own/own-history";
import { OwnHistoryBrokenError } from "../own/own-history-broken.error";
import { FileOwnHistoryRepository } from "./file-own-history.repository";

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
        // Begun with no note, no user (Fund 118: may be built again from frozen copies)
        isUntouched: true,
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

  describe("a history file that cannot be read (finding 6 v2)", () => {
    const fileOf = (path: string) =>
      `automation-${Buffer.from(path).toString("base64url")}.json.gz`;
    const day = () => new Date("2026-12-16T10:00:00Z");

    async function withBroken(path: string): Promise<FileOwnHistoryRepository> {
      await writeFile(join(dir, fileOf(path)), Buffer.from("{"));
      jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
      return new FileOwnHistoryRepository(dir, undefined, day);
    }

    afterEach(() => jest.restoreAllMocks());

    it("names the file when reading or saving, and never writes over it", async () => {
      const repository = await withBroken("homeace/bad.yaml");

      const read = repository.read(keyOf("homeace/bad.yaml"));
      await expect(read).rejects.toBeInstanceOf(OwnHistoryBrokenError);
      await expect(read).rejects.toMatchObject({ file: fileOf("homeace/bad.yaml") });
      await expect(addVersion(repository, "homeace/bad.yaml")).rejects.toBeInstanceOf(
        OwnHistoryBrokenError,
      );
      expect(await readFile(join(dir, fileOf("homeace/bad.yaml")))).toEqual(Buffer.from("{"));
    });

    it("gives a frozen copy of it no history of its own; other blueprints save as before", async () => {
      const repository = await withBroken("homeace/bad.yaml");

      for (const copy of ["homeace/bad_v2.yaml", "homeace/bad_v3_2.yaml"]) {
        await expect(addVersion(repository, copy)).rejects.toMatchObject({
          file: fileOf("homeace/bad.yaml"),
        });
      }
      await addVersion(repository, "homeace/bad_other.yaml");
      await addVersion(repository, "homeace/other.yaml");
      expect(await readdir(dir)).not.toContain(fileOf("homeace/bad_v2.yaml"));
    });

    it("keeps it aside on a restart, with a counter on the same day; then it saves anew", async () => {
      const repository = await withBroken("homeace/bad.yaml");
      const kept = `${fileOf("homeace/bad.yaml")}.broken-2026-12-16`;

      expect(await repository.restart(keyOf("homeace/bad.yaml"))).toBe(kept);
      await writeFile(join(dir, fileOf("homeace/bad.yaml")), Buffer.alloc(0));
      expect(await repository.restart(keyOf("homeace/bad.yaml"))).toBe(`${kept}-2`);

      expect(await readFile(join(dir, kept))).toEqual(Buffer.from("{"));
      expect(await readFile(join(dir, `${kept}-2`))).toEqual(Buffer.alloc(0));
      await addVersion(repository, "homeace/bad.yaml");
      await addVersion(repository, "homeace/bad_v2.yaml");
      expect(await repository.read(keyOf("homeace/bad.yaml"))).toMatchObject({
        versions: [{ number: 1 }],
      });
      expect((await repository.list("automation")).map((item) => item.path).sort()).toEqual([
        "homeace/bad.yaml",
        "homeace/bad_v2.yaml",
      ]);
    });

    it("restarts the broken main file from its frozen copy, whose note names it (counter-review G5)", async () => {
      const repository = await withBroken("homeace/bad.yaml");
      await repository.list("automation");
      const kept = `${fileOf("homeace/bad.yaml")}.broken-2026-12-16`;

      expect(await repository.restart(keyOf("homeace/bad_v2.yaml"))).toBe(kept);

      expect(await readFile(join(dir, kept))).toEqual(Buffer.from("{"));
      await addVersion(repository, "homeace/bad_v2.yaml");
      expect(await repository.restart(keyOf("homeace/bad_v2.yaml"))).toBeNull();
    });

    it("passes an error of the file system on and never keeps the file aside (counter-review G10)", async () => {
      // A folder where the file should be: reading fails with EISDIR, as a passing EACCES would
      await mkdir(join(dir, fileOf("homeace/locked.yaml")));
      const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
      const repository = new FileOwnHistoryRepository(dir, undefined, day);

      expect(await repository.list("automation")).toEqual([]);
      expect(warn).toHaveBeenCalledTimes(1);
      const read = repository.read(keyOf("homeace/locked.yaml"));
      await expect(read).rejects.not.toBeInstanceOf(OwnHistoryBrokenError);
      await expect(repository.restart(keyOf("homeace/locked.yaml"))).rejects.toMatchObject({
        code: "EISDIR",
      });
      expect(await readdir(dir)).toEqual([fileOf("homeace/locked.yaml")]);
    });

    it("touches nothing on a restart of a history that can be read or is not there", async () => {
      const repository = new FileOwnHistoryRepository(dir, undefined, day);
      await addVersion(repository, "homeace/a.yaml");
      const before = await readdir(dir);

      expect(await repository.restart(keyOf("homeace/a.yaml"))).toBeNull();
      expect(await repository.restart(keyOf("homeace/none.yaml"))).toBeNull();
      expect(await readdir(dir)).toEqual(before);
    });
  });

  describe("keeping a readable history aside (Fund 118)", () => {
    const fileOf = (path: string) =>
      `automation-${Buffer.from(path).toString("base64url")}.json.gz`;
    const day = () => new Date("2026-12-25T10:00:00Z");

    afterEach(() => jest.restoreAllMocks());

    it("renames it to .orphan-<day>, never deletes it, and names it with the reason in the log", async () => {
      const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
      const repository = new FileOwnHistoryRepository(dir, undefined, day);
      await addVersion(repository, "homeace/bad_v6.yaml");
      const before = await readFile(join(dir, fileOf("homeace/bad_v6.yaml")));
      const kept = `${fileOf("homeace/bad_v6.yaml")}.orphan-2026-12-25`;

      const name = await repository.putAside({
        ...keyOf("homeace/bad_v6.yaml"),
        isStale: () => true,
        why: "begun for a frozen copy",
      });

      expect(name).toBe(kept);
      expect(await readdir(dir)).toEqual([kept]);
      expect(await readFile(join(dir, kept))).toEqual(before);
      expect(await repository.read(keyOf("homeace/bad_v6.yaml"))).toBeNull();
      expect(await repository.list("automation")).toEqual([]);
      expect(String(warn.mock.calls[0]?.[0])).toContain("begun for a frozen copy");
    });

    it("touches nothing while it does not hold, or when there is none", async () => {
      const repository = new FileOwnHistoryRepository(dir, undefined, day);
      await addVersion(repository, "homeace/a.yaml");
      const before = await readdir(dir);

      const isStale = jest.fn(() => false);
      expect(
        await repository.putAside({ ...keyOf("homeace/a.yaml"), isStale, why: "x" }),
      ).toBeNull();
      expect(isStale).toHaveBeenCalledTimes(1);
      const none = { ...keyOf("homeace/none.yaml"), isStale: () => true, why: "x" };
      expect(await repository.putAside(none)).toBeNull();
      expect(await readdir(dir)).toEqual(before);
    });
  });
});
