import type { IncomingMessage } from "node:http";

/** The header with the HA user's ID, written the way the Supervisor writes it. */
const SUPERVISOR_USER_ID_HEADER = "X-Remote-User-Id";

/**
 * The ID of the HA user who opened HomeAce, read from the headers as they arrived: exactly one
 * header of that name, written the way the Supervisor writes it. Anything else names nobody.
 *
 * @returns null when no user is named.
 */
export function ingressUserId({ rawHeaders }: Pick<IncomingMessage, "rawHeaders">): string | null {
  // Name and value take turns in the list
  const positions = rawHeaders.flatMap((name, index) =>
    index % 2 === 0 && name.toLowerCase() === SUPERVISOR_USER_ID_HEADER.toLowerCase()
      ? [index]
      : [],
  );
  if (positions.length !== 1 || rawHeaders[positions[0]] !== SUPERVISOR_USER_ID_HEADER) return null;

  return rawHeaders[positions[0] + 1].trim() || null;
}
