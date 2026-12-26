/** The longest name a message says whole; on a phone that is about two lines. */
const MAX_NAME_LENGTH = 60;

/**
 * A name for a message: in one line, and cut where it would fill the screen (a block carries its
 * values in its name, and HA allows a description of any length).
 *
 * @example shortName("Licht\n Küche") // "Licht Küche"
 */
export function shortName(name: string): string {
  const letters = [...name.trim().replace(/\s+/g, " ")];
  if (letters.length <= MAX_NAME_LENGTH) return letters.join("");
  return `${letters
    .slice(0, MAX_NAME_LENGTH - 1)
    .join("")
    .trimEnd()}…`;
}
