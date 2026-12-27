import { REFUSED_CODE } from "@/utils/auth/loginReason";
import { openLoginWindow } from "@/utils/auth/loginWindow";
import { addressWithCode } from "@/utils/auth/pageAddress";

import { startLogin } from "./session";

/**
 * "Neu anmelden" while working: HA's page in a new window, so the work here stays; that window
 * tells this one through the channel and closes itself.
 *
 * @returns false when the browser blocked the window.
 */
export function loginInNewWindow(): boolean {
  const opened = openLoginWindow();
  if (!opened) return false;

  // A refused start: HomeAce's login page in that window says why, with "Fenster schließen"
  void startLogin().then((start) =>
    opened.location.assign(start.kind === "go" ? start.url : addressWithCode(REFUSED_CODE)),
  );
  return true;
}
