/** HA's page around HomeAce, with what tells HA's app and an installed HA from a browser tab. */
export type HaPageWindow = Window & {
  CustomEvent: typeof CustomEvent;
  externalApp?: unknown;
  externalAppV2?: unknown;
  webkit?: { messageHandlers?: { getExternalAuth?: unknown } };
};

/** Nothing else is opened in HA's window, whatever an answer says. */
const HA_PAGE =
  /^\/config\/(?:(?:automation|script|scene)\/(?:edit|show)\/(?!\.{1,2}$)[^/?#]+|helpers)$/;
const SHOW_PAGE = /^\/config\/[a-z]+\/show\//;
const INSTALLED = "(display-mode: standalone)";

/** Whether a path is HA's own page of an automation, a script or a scene, or its list of helpers. */
export function isHaPage(path: string): boolean {
  return HA_PAGE.test(path);
}

/** Whether HA's page only shows the entry (YAML without an id of its own). */
export function isShowPage(path: string): boolean {
  return SHOW_PAGE.test(path);
}

/**
 * HA's app on a phone, or HA installed like an app: a new tab would open outside of it, in a browser
 * that is not logged in.
 */
export function isHaApp(page: HaPageWindow): boolean {
  const { externalApp, externalAppV2, webkit } = page;
  const isCompanionApp = Boolean(
    externalApp || externalAppV2 || webkit?.messageHandlers?.getExternalAuth,
  );
  // iOS has its own word for a page on the home screen
  const { standalone } = page.navigator as Navigator & { standalone?: boolean };

  return isCompanionApp || standalone === true || page.matchMedia(INSTALLED).matches;
}

export type GoToHaPageOptions = { page: HaPageWindow; path: string };

/** Shows one of HA's pages in HA's own window, as its links do. HomeAce closes with it. */
export function goToHaPage({ page, path }: GoToHaPageOptions): void {
  page.history.pushState(null, "", path);
  page.dispatchEvent(new page.CustomEvent("location-changed", { detail: { replace: false } }));
}

/**
 * The demo app's page in HA's sidebar, `/<repository>_homeace_studio_demo` (also under
 * `/hassio/ingress/`). HA puts the repository's ID in front of the slug ("local" for a local build).
 */
const DEMO_PANEL = /^\/(?:hassio\/ingress\/)?([a-z0-9]+_homeace_studio)_demo(?:\/|$)/;

/** HA's page of an app in its app store, by the app's slug (checked on a throwaway HA). */
export const ADDON_PAGE_PREFIX = "/hassio/addon/";
const ADDON_PAGE_SUFFIX = "/info";

/**
 * HA's page of the real app, from the demo app's own page: both come from the same repository, so
 * they share its ID. Nothing has to be guessed; null when the address is not the demo app's.
 *
 * @example realAddonPage("/d47481fc_homeace_studio_demo") // "/hassio/addon/d47481fc_homeace_studio/info"
 */
export function realAddonPage(demoPath: string): string | null {
  const slug = DEMO_PANEL.exec(demoPath)?.[1];

  return slug ? `${ADDON_PAGE_PREFIX}${slug}${ADDON_PAGE_SUFFIX}` : null;
}
