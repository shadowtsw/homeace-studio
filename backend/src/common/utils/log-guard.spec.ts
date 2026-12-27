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

/** An error by any name: `error`, `err`, `e`, `exception`, `askError`, `saveErr`. */
const ERROR_NAME = String.raw`(?:\w*(?:error|err|exception)|e)`;

/**
 * A raw error text: `String(error)`, `${error}`, `error.message`, `(error as Error).message`, also of
 * an error with another name (`askError.message`, `String(saveErr)`).
 */
const RAW_ERROR = new RegExp(
  [
    String.raw`String\(\s*${ERROR_NAME}\s*\)`,
    String.raw`\$\{\s*${ERROR_NAME}\s*\}`,
    String.raw`\b\w*(?:error|err|exception)\)?\.message\b`,
  ].join("|"),
  "i",
);

/** Calls that mask what they get (one level of inner parentheses); a name inside is no raw text. */
const MASKED = /\b(?:logText|logError|historyFileForLog)\([^()]*(?:\([^()]*\)[^()]*)*\)/g;

/**
 * Names that hold a raw error text, up to the end of their statement: `const why = String(error)`,
 * also destructured (`const [file, why] = … String(error) …`).
 */
function rawNames(text: string): Set<string> {
  const names = new Set<string>();
  const declaration = /\b(?:const|let|var)\s+(\[[^\]]*\]|\{[^}]*\}|\w+)[^=;]*=([^;]*);/g;

  for (const [, target, value] of text.matchAll(declaration)) {
    if (!RAW_ERROR.test(value)) continue;
    for (const [name] of target.matchAll(/\w+/g)) names.add(name);
  }
  return names;
}

/**
 * Whether a logger call carries a raw error text, directly or through a name that holds one: the
 * name as a value (`${why}`, `warn(why)`, `, why)`), not as a word of the text ("Version file").
 */
function isRaw(call: string, names: ReadonlySet<string>): boolean {
  if (RAW_ERROR.test(call)) return true;

  const unmasked = call.replace(MASKED, "");
  return [...names].some((name) =>
    new RegExp(String.raw`(?:\$\{|[(,])\s*${name}\s*(?:\}|[),])`).test(unmasked),
  );
}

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
      const text = readFileSync(path, "utf8");
      const names = rawNames(text);
      for (const call of loggerCalls(text)) {
        const named = `${key}: ${call}`;
        if (isRaw(call, names) && !OWN_TEXT.has(named)) raw.push(named);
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

  it("finds it under another name and through a name that holds it (Gegenprüfung 265, F5)", () => {
    const sample = [
      "const [file, why] = isOwn ? [a, b] : [name, `not readable: ${String(error)}`];",
      "this.logger.warn(`The file ${historyFileForLog(file)} left: ${why}`);",
      "this.logger.warn(`The file ${historyFileForLog(file)} left: ${logText(why)}`);",
      "this.logger.warn(`Ask failed: ${askError.message}`);",
      "this.logger.warn(`Ask failed: ${error}`);",
      "this.logger.warn(`Ask failed: ${String(saveErr)}`);",
      "this.logger.warn(`Ask failed: ${logError(saveErr)}`);",
    ].join("\n");
    const names = rawNames(sample);

    expect([...names]).toEqual(["file", "why"]);
    expect(loggerCalls(sample).map((call) => isRaw(call, names))).toEqual([
      true,
      false,
      true,
      true,
      true,
      false,
    ]);
  });
});
