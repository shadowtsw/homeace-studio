/**
 * Who may reach the UI and the API:
 * - `ingress`: only HA's ingress (`ingress-only.ts`); the app and the demo app inside HA.
 * - `login`: a login with HA for the API (`auth/session-guard.ts`); HomeAce in its own container,
 *   turned on by HOMEACE_URL.
 * - `local`: only this computer (`local-only.ts`); development against a real HA, there is no login.
 * - `open`: everybody; the demo outside HA, whose home is invented (e.g. for a phone on the network).
 */
export type RequestGuard = "ingress" | "login" | "local" | "open";

export type RequestGuardOptions = {
  /** Runs as an app inside HA, talking to HA through the Supervisor. */
  isAddon: boolean;
  isDemo: boolean;
  /** `HOMEACE_INGRESS_ONLY` is on (the demo app). */
  isIngressOnly: boolean;
  /**
   * The Supervisor gave the app a token, so it runs inside HA. A second sign for the demo app, should
   * its flag ever be lost: it only ever closes, never opens anything.
   */
  hasSupervisorToken: boolean;
  /** HOMEACE_URL is set and valid (`auth/auth-config.ts`); counts only against a real HA outside. */
  hasLogin: boolean;
};

/** The start log says which guard is on. */
export const REQUEST_GUARD_LOG: Record<RequestGuard, string> = {
  ingress: "Only HA's ingress may reach the UI and the API",
  login: "The API needs a login with Home Assistant (HOMEACE_URL)",
  local: "Only this computer may reach the UI and the API",
  open: "Demo outside HA: everybody on the network may reach the UI and the API",
};

/**
 * The guard in front of the UI and the API.
 *
 * @example
 * requestGuard({ isAddon: false, isDemo: true, isIngressOnly: true, hasSupervisorToken: false, hasLogin: false })
 * // "ingress"
 */
export function requestGuard({
  isAddon,
  isDemo,
  isIngressOnly,
  hasSupervisorToken,
  hasLogin,
}: RequestGuardOptions): RequestGuard {
  // Inside HA nothing else counts: the app stays exactly as it is, whatever else is set
  if (isAddon || isIngressOnly || hasSupervisorToken) return "ingress";
  if (isDemo) return "open";

  return hasLogin ? "login" : "local";
}

/**
 * Whether this is the demo app: demo mode inside HA, told by its flag or by the Supervisor's token.
 * Then the app turns off what has no part in trying it out (the `DEMO_ADDON` token).
 */
export function isDemoAddon({
  isDemo,
  isIngressOnly,
  hasSupervisorToken,
}: Omit<RequestGuardOptions, "isAddon" | "hasLogin">): boolean {
  return isDemo && (isIngressOnly || hasSupervisorToken);
}

/** Whether the Supervisor set a token (`SUPERVISOR_TOKEN`); blank counts as none. */
export function isSupervisorTokenSet(value: string | undefined): boolean {
  return Boolean(value?.trim());
}
