import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { StartProblem } from "../common/start-problem";
import { OVERLAY_VERSION } from "./overlay.model";

/**
 * The format number of the overlay file when it is higher than the one this version writes, else
 * null. A file that is missing, damaged or without a number is no matter of this check.
 */
function newerFormatOf(overlayFile: string): number | null {
  try {
    const kept = JSON.parse(readFileSync(overlayFile, "utf8")) as { version?: unknown } | null;
    const version = kept?.version;
    return typeof version === "number" && version > OVERLAY_VERSION ? version : null;
  } catch {
    return null;
  }
}

/** What is wrong and how to go on, or null. */
function newerDataText(overlayFile: string): { problem: string; wayOut: string } | null {
  const format = newerFormatOf(overlayFile);
  if (format === null) return null;

  return {
    problem:
      `a newer version of HomeAce Studio wrote the data in ${dirname(resolve(overlayFile))} ` +
      `(format ${format}, this version knows ${OVERLAY_VERSION}).`,
    wayOut: "Use the newer version again, or bring back the backup from before the update.",
  };
}

/**
 * Going back to an older image is one line in the compose file, and nothing brings the data back with
 * it: this version would read the newer file as its own and write it back in the old form.
 *
 * @throws StartProblem with the way out; the file stays as it is.
 */
export function checkDataFormat(overlayFile: string): void {
  const text = newerDataText(overlayFile);
  if (text) throw new StartProblem(`HomeAce Studio does not start: ${text.problem} ${text.wayOut}`);
}

/**
 * The same as a line for the log, or null: inside HA a restored backup brings the data back together
 * with the app, so the start goes on.
 */
export function newerDataWarning(overlayFile: string): string | null {
  const text = newerDataText(overlayFile);
  if (!text) return null;

  const problem = text.problem.charAt(0).toUpperCase() + text.problem.slice(1);
  return `${problem} Saving with this version can lose what only the newer one knows. ${text.wayOut}`;
}
