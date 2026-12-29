import { accessSync, constants, type Dirent, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

import { OWN_HISTORY_FOLDER } from "../blueprints/repositories/own-history.repository";
import { StartProblem } from "../common/start-problem";
import { REPORT_FOLDER } from "../dryrun/dryrun-check.runner";
import { VERSIONS_FOLDER } from "../versions/versions.constants";
import { OVERLAY_TEMP_SUFFIX } from "./overlay.constants";

/** The data folder of the image (OVERLAY_FILE in the Dockerfile). */
const IMAGE_DATA_FOLDER = "/config";

/** The folders HomeAce makes next to the overlay file. A new one belongs here too. */
const OWN_FOLDERS = [VERSIONS_FOLDER, OWN_HISTORY_FOLDER, REPORT_FOLDER];

/** An error of the file system as Node throws it: its code says what is wrong ("EACCES"). */
function codeOf(error: unknown): string {
  return (error as NodeJS.ErrnoException).code ?? "unknown";
}

function advice(path: string, code: string): string {
  const problem = `HomeAce Studio does not start: it cannot save in ${path} (${code}).`;
  if (code === "EROFS") {
    return `${problem} Mount a volume there, without ":ro" at its end.`;
  }

  return (
    `${problem} The folder and everything in it must belong to the user the container runs as ` +
    '(the line "user:", 1000:1000 in the template): change the owner once with chown -R.'
  );
}

export type DataFolderCheckOptions = {
  /** The overlay file (OVERLAY_FILE); everything HomeAce keeps lies next to it. */
  overlayFile: string;
  /** Whether this process may use a path like that (accessSync in the app). */
  access?: (path: string, mode: number) => void;
  /** What a folder holds (readdirSync in the app). */
  list?: (path: string) => Dirent[];
};

/**
 * What is wrong with the data folder of HomeAce's own container, or null. Inside HA the Supervisor
 * hands the folder over and the app runs as root; in a container a volume made by root or files
 * brought over from the app belong to somebody else, and every save would fail with a server error
 * long after the start.
 *
 * Every file is replaced (temporary file, then rename), so the folders must be writable; the files
 * need only be readable. A folder that does not exist yet is made later and is no problem here.
 * Next to its own things HomeAce leaves everything alone (`lost+found` on a disk of its own, say).
 */
export function dataFolderProblem({
  overlayFile,
  access = accessSync,
  list = (path) => readdirSync(path, { withFileTypes: true }),
}: DataFolderCheckOptions): string | null {
  const refusedWith = (path: string, mode: number): string | null => {
    try {
      access(path, mode);
      return null;
    } catch (error) {
      return codeOf(error);
    }
  };

  const dataFolder = dirname(resolve(overlayFile));
  const overlayName = basename(overlayFile);
  const ownNames = new Set([overlayName, overlayName + OVERLAY_TEMP_SUFFIX, ...OWN_FOLDERS]);

  const problemIn = (folder: string): string | null => {
    const code = refusedWith(folder, constants.R_OK | constants.W_OK | constants.X_OK);
    if (code === "ENOENT") return null;
    if (code !== null) return advice(folder, code);

    for (const entry of list(folder)) {
      if (folder === dataFolder && !ownNames.has(entry.name)) continue;

      const path = join(folder, entry.name);
      if (entry.isDirectory()) {
        const problem = problemIn(path);
        if (problem !== null) return problem;
      } else if (entry.isFile()) {
        const fileCode = refusedWith(path, constants.R_OK);
        if (fileCode !== null && fileCode !== "ENOENT") return advice(path, fileCode);
      }
    }

    return null;
  };

  return problemIn(dataFolder);
}

/** @throws StartProblem with the way out when HomeAce could not save in its data folder. */
export function checkDataFolder(options: DataFolderCheckOptions): void {
  const problem = dataFolderProblem(options);
  if (problem !== null) throw new StartProblem(problem);
}

export type NotMountedOptions = {
  /** The folder of the overlay file, as the start resolved it. */
  folder: string;
  /** The device a path lies on (statSync in the app). */
  deviceOf?: (path: string) => number;
};

/**
 * The start log's warning when no volume is mounted on the image's data folder: everything works, until
 * the next update makes a new container and all of it is gone. Null when there is nothing to say.
 */
export function notMountedWarning({
  folder,
  deviceOf = (path) => statSync(path).dev,
}: NotMountedOptions): string | null {
  if (folder !== IMAGE_DATA_FOLDER) return null;
  // A volume or a folder of the host is another device than the container's own files
  if (deviceOf(folder) !== deviceOf("/")) return null;

  return (
    `No volume is mounted on ${folder}: what HomeAce keeps (settings, notes, versions) is lost as soon ` +
    "as the container is made anew, with the next update at the latest. Mount a volume there."
  );
}
