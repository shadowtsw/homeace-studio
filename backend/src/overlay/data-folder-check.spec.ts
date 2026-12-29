import type { Dirent } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { checkDataFolder, dataFolderProblem, notMountedWarning } from "./data-folder-check";

const FOLDER = resolve("/config");

/** A folder tree in memory: names ending in "/" are folders; `refused` paths answer with a code. */
function tree(names: string[], refused: Record<string, string> = {}) {
  const refusedAt = Object.fromEntries(
    Object.entries(refused).map(([name, code]) => [join(FOLDER, name), code]),
  );

  return {
    overlayFile: "/config/overlay.json",
    access: jest.fn((path: string) => {
      if (refusedAt[path]) throw Object.assign(new Error("refused"), { code: refusedAt[path] });
    }),
    list: jest.fn((path: string) =>
      names
        .filter((name) => join(FOLDER, name, "..") === path)
        .map(
          (name) =>
            ({
              name: name.replace(/\/$/, "").split("/").at(-1),
              isDirectory: () => name.endsWith("/"),
              isFile: () => !name.endsWith("/"),
            }) as Dirent,
        ),
    ),
  };
}

describe("dataFolderProblem", () => {
  it("finds nothing in an empty folder and in one HomeAce filled before", () => {
    expect(dataFolderProblem(tree([]))).toBeNull();
    expect(
      dataFolderProblem(tree(["overlay.json", "versions/", "versions/automation.a.json"])),
    ).toBeNull();
  });

  it("leaves a folder that does not exist yet alone: the first save makes it", () => {
    expect(dataFolderProblem(tree([], { "": "ENOENT" }))).toBeNull();
  });

  it("names a folder that belongs to root, and the way out", () => {
    const problem = dataFolderProblem(tree([], { "": "EACCES" }));

    expect(problem).toContain(`cannot save in ${FOLDER} (EACCES)`);
    expect(problem).toContain("chown -R");
  });

  it("finds a folder inside that still belongs to somebody else (brought over from the app)", () => {
    const problem = dataFolderProblem(
      tree(["overlay.json", "versions/", "versions/a.json"], { versions: "EACCES" }),
    );

    expect(problem).toContain(join(FOLDER, "versions"));
  });

  it("finds a file it may not even read", () => {
    const problem = dataFolderProblem(
      tree(["versions/", "versions/a.json"], { "versions/a.json": "EACCES" }),
    );

    expect(problem).toContain(join(FOLDER, "versions", "a.json"));
  });

  it.each(["versions", "blueprint-versions", "dryrun-check"])(
    "looks into %s: the folder, a folder and a file in it",
    (own) => {
      const names = [`${own}/`, `${own}/more/`, `${own}/a.json`];

      for (const refused of [own, `${own}/more`, `${own}/a.json`]) {
        const problem = dataFolderProblem(tree(names, { [refused]: "EACCES" }));
        expect(problem).toContain(`${join(FOLDER, refused)} (EACCES)`);
      }
    },
  );

  it.each(["overlay.json", "overlay.json.tmp"])("looks at %s", (file) => {
    expect(dataFolderProblem(tree([file], { [file]: "EACCES" }))).toContain(join(FOLDER, file));
  });

  it("leaves alone what is not HomeAce's own (a disk with lost+found, a file put there)", () => {
    const names = ["lost+found/", "notes.txt", "overlay.json", "versions/"];
    const refused = { "lost+found": "EACCES", "notes.txt": "EACCES" };

    expect(dataFolderProblem(tree(names, refused))).toBeNull();
  });

  it("says something else for a volume mounted read-only: a new owner would not help", () => {
    const problem = dataFolderProblem(tree([], { "": "EROFS" }));

    expect(problem).toContain('":ro"');
    expect(problem).not.toContain("chown");
  });

  it("takes a real folder on this computer", async () => {
    const folder = await mkdtemp(join(tmpdir(), "homeace-data-"));
    try {
      await mkdir(join(folder, "versions"));
      await writeFile(join(folder, "overlay.json"), "{}");

      expect(() => checkDataFolder({ overlayFile: join(folder, "overlay.json") })).not.toThrow();
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});

describe("notMountedWarning", () => {
  const devices = (config: number) => (path: string) => (path === "/config" ? config : 1);

  it("warns when the folder is part of the container itself", () => {
    expect(notMountedWarning({ folder: "/config", deviceOf: devices(1) })).toContain(
      "No volume is mounted on /config",
    );
  });

  it("says nothing with a volume", () => {
    expect(notMountedWarning({ folder: "/config", deviceOf: devices(2) })).toBeNull();
  });

  it("says nothing about another folder (development)", () => {
    expect(notMountedWarning({ folder: "/home/me/data", deviceOf: devices(1) })).toBeNull();
  });
});

describe("checkDataFolder", () => {
  it("stops the start", () => {
    expect(() => checkDataFolder(tree([], { "": "EACCES" }))).toThrow(
      "HomeAce Studio does not start",
    );
  });
});
