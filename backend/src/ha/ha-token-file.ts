import { readFileSync, statSync } from "node:fs";

/** A long-lived token of HA is a few hundred characters; anything far bigger is the wrong file. */
export const HA_TOKEN_FILE_MAX_BYTES = 16 * 1024;

/** Printable ASCII without spaces: what HA's tokens are made of; a stray line break is trimmed. */
const TOKEN_CHARACTERS = /^[\x21-\x7E]+$/;

export type ReadHaTokenOptions = {
  /** HA_TOKEN */
  token: string | undefined;
  /** HA_TOKEN_FILE: a file that holds the token, e.g. a Docker secret (/run/secrets/ha_token). */
  tokenFile: string | undefined;
  /** Size of a file in bytes (statSync in the app). */
  fileSize?: (path: string) => number;
  /** Text of a file (readFileSync in the app). */
  readText?: (path: string) => string;
};

/**
 * The token for HA from HA_TOKEN or from the file HA_TOKEN_FILE names, so it need not stand in the
 * compose file. A wrong setting stops the start with a message that names the variable and the
 * file, never what is in it.
 *
 * @returns The token, or undefined when neither is set (inside HA, the demo).
 * @throws Error when both are set, or the file is missing, too large, empty or holds more than a
 *   token.
 */
export function readHaToken({
  token,
  tokenFile,
  fileSize = (path) => statSync(path).size,
  readText = (path) => readFileSync(path, "utf8"),
}: ReadHaTokenOptions): string | undefined {
  const given = token?.trim();
  const path = tokenFile?.trim();
  if (given && path) throw new Error("Set HA_TOKEN or HA_TOKEN_FILE, not both");
  if (!path) return given || undefined;

  const unreadable = `HA_TOKEN_FILE: cannot read ${path}. Does it exist, and may the user the container runs as read it?`;
  let size: number;
  try {
    size = fileSize(path);
  } catch {
    throw new Error(unreadable);
  }
  if (size > HA_TOKEN_FILE_MAX_BYTES) {
    throw new Error(`HA_TOKEN_FILE: ${path} is larger than a token (${size} bytes)`);
  }

  let text: string;
  try {
    text = readText(path).trim();
  } catch {
    throw new Error(unreadable);
  }
  if (!TOKEN_CHARACTERS.test(text)) {
    throw new Error(`HA_TOKEN_FILE: ${path} must hold only the token, on one line`);
  }

  return text;
}
