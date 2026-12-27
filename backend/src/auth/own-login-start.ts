import { OWN_FETCH_SITES } from "../ha/local-only";

/** Sec-Fetch-Mode of a page being opened (the address bar, a link, `location`, a new window). */
const NAVIGATE_MODE = "navigate";

export type LoginStartHeaders = {
  /** The Sec-Fetch-Site header. */
  fetchSite: string | undefined;
  /** The Sec-Fetch-Mode header. */
  fetchMode: string | undefined;
};

/**
 * Whether a login start comes from HomeAce's own page or the address bar (Session 260 F3). Without
 * this, any page the admin has open could load `/api/auth/login` as an image twenty times a minute
 * and keep everybody at "busy". Browsers say in Sec-Fetch-Site whose page asked and in
 * Sec-Fetch-Mode whether a page is being opened; HomeAce's button and the "Neu anmelden" window send
 * "same-origin" and "navigate". Without these headers (an old browser, a script) a start still
 * counts: the limits in LoginStates hold for those.
 *
 * @example isOwnLoginStart({ fetchSite: "cross-site", fetchMode: "no-cors" }) // false (an <img>)
 */
export function isOwnLoginStart({ fetchSite, fetchMode }: LoginStartHeaders): boolean {
  const isOwnSite = fetchSite === undefined || OWN_FETCH_SITES.has(fetchSite);
  const isOpeningPage = fetchMode === undefined || fetchMode === NAVIGATE_MODE;

  return isOwnSite && isOpeningPage;
}
