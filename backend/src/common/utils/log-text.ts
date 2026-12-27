/** Longest text of the user a log line carries; names may be up to 1000 characters. */
const MAX_LOGGED = 200;

/** Longest error text a log line carries: HA's answers can be long, the cause is in front. */
const MAX_LOGGED_ERROR = 1000;

/** C1 control characters: NEL (U+0085) ends a line, CSI (U+009B) steers a terminal. */
const C1_FIRST = 0x80;
const C1_LAST = 0x9f;

/** Line and paragraph separator (U+2028, U+2029): some log views start a new line there. */
const LINE_SEPARATORS: ReadonlySet<number> = new Set([0x2028, 0x2029]);

const BACKSLASH = String.fromCharCode(92);
const HEX_DIGITS = 4;

/** Whether JSON leaves the character raw although a log view may break the line there. */
function isLeftRawByJson(code: number): boolean {
  return (code >= C1_FIRST && code <= C1_LAST) || LINE_SEPARATORS.has(code);
}

/** The JSON escape of one character: a backslash, "u" and four hex digits. */
function jsonEscape(code: number): string {
  return `${BACKSLASH}u${code.toString(16).padStart(HEX_DIGITS, "0")}`;
}

/**
 * A text from outside (a name the user typed) for one log line: quoted the JSON way, so a line break
 * or a quote in it stays inside the quotes as an escape and can never start a line of its own, and
 * cut to `maxLength` characters. C1 control characters and the line and paragraph separators, which
 * JSON leaves raw, become escapes too. Null (nothing written there) reads "(none)".
 *
 * @example logText("Flur aus") // "\"Flur aus\"", shown in the log as "Flur aus" with its quotes
 */
export function logText(text: string | null, maxLength = MAX_LOGGED): string {
  if (text === null) return "(none)";

  const quoted = JSON.stringify([...text].slice(0, maxLength).join(""));

  return [...quoted]
    .map((char) => {
      const code = char.codePointAt(0) ?? 0;
      return isLeftRawByJson(code) ? jsonEscape(code) : char;
    })
    .join("");
}

/**
 * An error for one log line, through the same mask as {@link logText}: HA's error texts carry what
 * HA was given, a name with a line break too. Cut to {@link MAX_LOGGED_ERROR} characters.
 *
 * @example logError(new Error("Flur aus")) // "\"Error: Flur aus\""
 */
export function logError(error: unknown): string {
  return logText(String(error), MAX_LOGGED_ERROR);
}

/**
 * The code places of an error's stack ("at …" lines) after its message: the message comes first in
 * the stack and {@link logError} already logs it masked; a line in it that looks like a code place
 * is left out too. Undefined when there is no stack or it does not start with the message.
 */
export function stackFrames(error: unknown): string | undefined {
  if (!(error instanceof Error) || !error.stack) return undefined;

  const head = String(error);
  if (!error.stack.startsWith(head)) return undefined;

  const frames = error.stack
    .slice(head.length)
    .split("\n")
    .filter((line) => line.trimStart().startsWith("at "));
  return frames.length > 0 ? frames.join("\n") : undefined;
}
