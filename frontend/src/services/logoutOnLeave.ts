import { endLoginOnLeave, forgetLogin } from "./logout";

export type LogOutOnLeaveOptions = {
  /** Asked at the moment the page closes: whether logging out is decided by then. */
  isDecided: () => boolean;
  /** Everything is sent; the page is hidden and must not go on. */
  onLeft: () => void;
  /** The browser brought the page back from its memory: it must not show anything of the user. */
  onBack: () => void;
};

/**
 * Logging out takes a moment, because a scene trial goes back first. A page that closes in that time
 * (tab closed, reload, another address) cannot wait for it any more and logs out with one last
 * request, else the login would live on although the user clicked "Abmelden". A scene trial's own
 * last request went out before (`provideSceneTrial`), while the login still counted.
 *
 * @returns Ends it: the logout is through, did not work, or the user decided otherwise.
 */
export function logOutOnLeave({ isDecided, onLeft, onBack }: LogOutOnLeaveOptions): () => void {
  const leave = (): void => {
    if (!isDecided()) return;

    stop();
    endLoginOnLeave();
    forgetLogin();
    // What the browser keeps in its memory is this state: with nothing to see
    document.documentElement.style.visibility = "hidden";
    window.addEventListener("pageshow", (event) => event.persisted && onBack(), { once: true });
    onLeft();
  };
  const stop = (): void => window.removeEventListener("pagehide", leave);
  window.addEventListener("pagehide", leave);

  return stop;
}
