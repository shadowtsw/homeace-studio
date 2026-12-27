/**
 * A name of this browser's storage or channel that belongs to this HomeAce alone. Both are shared by
 * everything under one address (scheme, host and port); behind a reverse proxy two HomeAce may stand
 * there in different folders, and each keeps its own login.
 *
 * @example ownName("homeace.auth") // "homeace.auth", below "https://home.example/two/": "homeace.auth:/two/"
 */
export function ownName(name: string): string {
  const folder = new URL(".", window.location.href).pathname;

  return folder === "/" ? name : `${name}:${folder}`;
}
