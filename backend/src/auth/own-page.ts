/**
 * Whether a login POST comes from HomeAce's own page: the start (Session 263 G2) and exchanging the
 * one-time code for the key. Without this, any page the admin has open could start logins twenty
 * times a minute and keep everybody at "busy".
 *
 * It is a POST, and browsers send `Origin` with every POST, over http too. Sec-Fetch-Site
 * (Session 260 F3) was not enough: browsers send it only to https and localhost, so under
 * `http://nas:8099` or a LAN IP it was always missing and every foreign `<img>` counted. A GET
 * (a link, an image, the address bar) starts nothing at all.
 *
 * Without `Origin` it is refused too, the stricter choice: every browser sends it with a POST, so
 * only a script lacks it, and a script needs nothing meant for the page (it could send any Origin it
 * likes; the limits in LoginStates hold for it either way). "null" (a sandboxed frame, a
 * page of no address) is no address and refused as well.
 *
 * @param origin - The Origin header.
 * @param ownUrl - HOMEACE_URL as `AuthConfig.clientId` gives it.
 * @example isFromOwnPage({ origin: "http://evil.example", ownUrl: "http://nas:8099/" }) // false
 */
export function isFromOwnPage({
  origin,
  ownUrl,
}: {
  origin: string | undefined;
  ownUrl: string;
}): boolean {
  if (origin === undefined || !URL.canParse(origin)) return false;

  return new URL(origin).origin === new URL(ownUrl).origin;
}
