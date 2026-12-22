/** Longest text of the user a log line carries; names may be up to 1000 characters. */
const MAX_LOGGED = 200;

/**
 * A text from outside (a name the user typed) for one log line: quoted the JSON way, so a line break
 * or a quote in it stays inside the quotes as an escape and can never start a line of its own, and
 * cut to {@link MAX_LOGGED} characters. Null (nothing written there) reads "(none)".
 *
 * @example logText("Flur aus") // "\"Flur aus\"", shown in the log as "Flur aus" with its quotes
 */
export function logText(text: string | null): string {
  if (text === null) return "(none)";
  return JSON.stringify([...text].slice(0, MAX_LOGGED).join(""));
}
