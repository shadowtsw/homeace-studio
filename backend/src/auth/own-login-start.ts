import { OWN_FETCH_SITES } from "../ha/local-only";

/**
 * Whether a login start comes from HomeAce's own page or the address bar (Session 260 F3). Without
 * this, any page the admin has open could load `/api/auth/login` as an image twenty times a minute
 * and keep everybody at "busy". Browsers say in Sec-Fetch-Site whose page asked: HomeAce's button
 * and the "Neu anmelden" window send "same-origin", the address bar and a bookmark "none"; another
 * site's image, frame or link "cross-site", another port of the same host "same-site". Without the
 * header (an old browser, a script) a start still counts: the limits in LoginStates hold for those.
 *
 * Sec-Fetch-Mode is not asked: a foreign page never sends "same-origin", and Node's fetch always
 * sends "cors", which would only lock out scripts that may start a login anyway.
 *
 * @param fetchSite - The Sec-Fetch-Site header.
 * @example isOwnLoginStart("cross-site") // false (an <img> on another page)
 */
export function isOwnLoginStart(fetchSite: string | undefined): boolean {
  return fetchSite === undefined || OWN_FETCH_SITES.has(fetchSite);
}
