import { logText } from "./log-text";

/** How many characters of a user ID the log shows: enough to tell users apart, not the whole ID. */
const LOGGED_ID_LENGTH = 8;

/**
 * A HA user ID for one log line: only its first characters, never a name.
 *
 * @example shortId("0123456789abcdef") // "\"01234567…\""
 */
export function shortId(userId: string): string {
  return logText(`${userId.slice(0, LOGGED_ID_LENGTH)}…`);
}
