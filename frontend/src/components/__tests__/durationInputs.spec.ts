import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

import { HELPER_FIELDS } from "@/constants/helperFields";

/**
 * Guard for durations (0.17.3, Fund 76; docs/ui/layout.md → "Durations"): every duration is typed
 * in the fields of the flow, one per part (`DurationFields`), never as free text like "h:mm:ss",
 * whose reading nobody can see ("00:05" is five minutes for HA, it was five seconds in a tile). A
 * new free-text duration shows itself by one of these: a placeholder written as a clock, a text
 * that names the format, a parser for typed durations, or a helper field of kind "text".
 */
const SOURCE = join(__dirname, "..", "..");
const CODE_FOLDERS = ["components", "composables", "utils", "constants", "stores"];

/** A placeholder that shows a clock: `placeholder="0:05:00"`, `placeholder: "00:05:00"`. */
const CLOCK_PLACEHOLDER = /placeholder\s*[=:]\s*["'`]\s*[+-]?\d{1,3}:\d{2}/;
/** A text that asks for a format: "hh:mm:ss", "h:mm", "чч:мм:сс". */
const FORMAT_WORDS = /(?<!\p{L})(h{1,2}|ч{1,2}):(mm|мм)(?!\p{L})/iu;
/** A function that reads a typed duration. */
const DURATION_PARSER = /\bparse\w*Duration\b/;

function filesBelow(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return item.name === "__tests__" ? [] : filesBelow(path);
    return /\.(vue|ts)$/.test(item.name) ? [path] : [];
  });
}

/** Lines of the app's code that match, as "file:line: text". */
function hits(pattern: RegExp, folders: string[]): string[] {
  return folders
    .flatMap((folder) => filesBelow(join(SOURCE, folder)))
    .flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, index) =>
          pattern.test(line) ? [`${relative(SOURCE, file)}:${index + 1}: ${line.trim()}`] : [],
        ),
    );
}

describe("a duration is never typed as free text (0.17.3, Fund 76)", () => {
  it("no field shows a clock as its placeholder", () => {
    expect(hits(CLOCK_PLACEHOLDER, CODE_FOLDERS)).toEqual([]);
  });

  it("no text asks for a format like hh:mm:ss, in any language", () => {
    expect(hits(FORMAT_WORDS, ["locales"])).toEqual([]);
  });

  it("nothing reads a typed duration; the fields hold numbers", () => {
    expect(hits(DURATION_PARSER, CODE_FOLDERS)).toEqual([]);
  });

  it("a helper's duration is a field of kind duration", () => {
    const durations = Object.values(HELPER_FIELDS)
      .flat()
      .filter((field) => /duration/i.test(field.key));

    expect(durations.length).toBeGreaterThan(0);
    expect(durations.filter((field) => field.kind !== "duration")).toEqual([]);
  });
});
