import { openWindow } from "./pageAddress";

/**
 * The window "Neu anmelden" opens while working, so the work in this tab stays (docs/features/
 * docker-login.md): HA's page in it, then HomeAce, which tells the other tabs and closes it.
 */

/** What the window shows until the login start answered. */
const EMPTY_PAGE = "about:blank";
const LOGIN_WINDOW_NAME = "homeace-login";
/** Set on the opener, so the window it opened knows it is the login window (not any other tab). */
const LOGIN_WINDOW_MARK = "homeaceLoginWindow";

type MarkedWindow = Window & { [LOGIN_WINDOW_MARK]?: Window | null };

/** Opens it empty during the click (browsers allow a window only then); null when blocked. */
export function openLoginWindow(): Window | null {
  const opened = openWindow({ url: EMPTY_PAGE, name: LOGIN_WINDOW_NAME });
  (window as MarkedWindow)[LOGIN_WINDOW_MARK] = opened;

  return opened;
}

/** Whether this page stands in such a window. */
export function isOpenedForLogin(): boolean {
  try {
    const opener = window.opener as MarkedWindow | null;
    return opener !== null && opener[LOGIN_WINDOW_MARK] === window;
  } catch {
    // Another site opened this tab: not ours
    return false;
  }
}
