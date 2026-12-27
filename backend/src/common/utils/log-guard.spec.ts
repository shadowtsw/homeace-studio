import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const SRC = join(__dirname, "..", "..");

/** Every source file below src/ (no specs, no core copy), found anew on each run. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "core" ? [] : sourceFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".spec.ts") ? [path] : [];
  });
}

/** The text of every logger call (`logger.warn(…)` up to its closing parenthesis). */
function loggerCalls(text: string): string[] {
  const calls: string[] = [];
  const start = /\blogger\.(?:log|warn|error|debug|verbose|fatal)\(/g;

  for (let found = start.exec(text); found; found = start.exec(text)) {
    let depth = 0;
    let end = found.index + found[0].length - 1;
    for (; end < text.length; end++) {
      if (text[end] === "(") depth++;
      if (text[end] === ")" && --depth === 0) break;
    }
    calls.push(text.slice(found.index, end + 1));
  }
  return calls;
}

/** A raw error text: `String(error)`, `error.message`, `(error as Error).message`. */
const RAW_ERROR =
  /String\(\s*(?:error|err|e|exception)\s*\)|\b(?:error|err|exception)\)?\.message\b/i;

/**
 * Logged raw on purpose: errors whose whole text is HomeAce's own (no word of HA or the user in it),
 * as `<file>: <call>`. A new place is red until it uses `logError` or is named here.
 */
const OWN_TEXT = new Set([
  // HaLoginUnreachableError: our words and our own path
  "auth/auth.service.ts: logger.warn(error.message)",
  // HaTimeoutError, HaUnreachableError, DemoLimitError: our words
  "common/api/api-exception.filter.ts: logger.warn(exception.message)",
  "common/api/api-exception.filter.ts: logger.warn(`${exception.message} (logged once until the demo restarts)`)",
  // HaAnswerTooLargeError: our words and the command type HomeAce sent
  "ha/ha-connection.service.ts: logger.warn(error.message)",
  "ha/ha-rest.service.ts: logger.warn(error.message)",
]);

describe("log guard: an error text reaches the log only through logError (L3)", () => {
  it("no logger call carries a raw error text, apart from our own errors named above", () => {
    const raw: string[] = [];

    for (const path of sourceFiles(SRC)) {
      const key = relative(SRC, path).split(sep).join("/");
      for (const call of loggerCalls(readFileSync(path, "utf8"))) {
        const named = `${key}: ${call}`;
        if (RAW_ERROR.test(call) && !OWN_TEXT.has(named)) raw.push(named);
      }
    }

    expect(raw).toEqual([]);
  });

  it("finds a raw error text, also over several lines", () => {
    const sample = [
      "this.logger.warn(`Could not end a login: ${String(error)}`);",
      "this.logger.error(\n  `Failed (${(error as Error).message})`,\n);",
      "logger.warn(`ok: ${logError(error)}`);",
    ].join("\n");

    expect(loggerCalls(sample).map((call) => RAW_ERROR.test(call))).toEqual([true, true, false]);
  });
});
