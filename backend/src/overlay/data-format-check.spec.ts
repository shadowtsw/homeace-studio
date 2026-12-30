import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { StartProblem } from "../common/start-problem";
import { checkDataFormat, newerDataWarning } from "./data-format-check";
import { OVERLAY_VERSION } from "./overlay.model";

const NEWER = OVERLAY_VERSION + 1;

describe("data written by a newer version", () => {
  let folder: string;
  let overlayFile: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "homeace-format-"));
    overlayFile = join(folder, "overlay.json");
  });

  afterEach(() => rm(folder, { recursive: true, force: true }));

  it("ends the start in the container with the way out, and leaves the file as it is", async () => {
    const kept = `{"version":${NEWER},"folders":{"new":"form"}}`;
    await writeFile(overlayFile, kept);

    expect(() => checkDataFormat(overlayFile)).toThrow(StartProblem);
    expect(() => checkDataFormat(overlayFile)).toThrow(
      `HomeAce Studio does not start: a newer version of HomeAce Studio wrote the data in ${folder} ` +
        `(format ${NEWER}, this version knows ${OVERLAY_VERSION}). Use the newer version again, or ` +
        "bring back the backup from before the update.",
    );
    expect(await readFile(overlayFile, "utf8")).toBe(kept);
  });

  it("is one line in the log inside HA", async () => {
    await writeFile(overlayFile, JSON.stringify({ version: NEWER }));

    expect(newerDataWarning(overlayFile)).toBe(
      `A newer version of HomeAce Studio wrote the data in ${folder} (format ${NEWER}, this version ` +
        `knows ${OVERLAY_VERSION}). Saving with this version can lose what only the newer one knows. ` +
        "Use the newer version again, or bring back the backup from before the update.",
    );
  });

  it.each([
    ["this version's format", JSON.stringify({ version: OVERLAY_VERSION })],
    ["an older one", JSON.stringify({ version: 0 })],
    ["no number", "{}"],
    ["a number as text", JSON.stringify({ version: String(NEWER) })],
    ["no object", "null"],
    ["a damaged file", '{"version": 2'],
  ])("says nothing about %s", async (_name, kept) => {
    await writeFile(overlayFile, kept);

    expect(() => checkDataFormat(overlayFile)).not.toThrow();
    expect(newerDataWarning(overlayFile)).toBeNull();
  });

  it("says nothing before the first save", () => {
    expect(() => checkDataFormat(overlayFile)).not.toThrow();
    expect(newerDataWarning(overlayFile)).toBeNull();
  });
});
