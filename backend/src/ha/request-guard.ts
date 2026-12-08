/**
 * Who may reach the UI and the API:
 * - `ingress`: only HA's ingress (`ingress-only.ts`); the app and the demo app inside HA.
 * - `local`: only this computer (`local-only.ts`); development against a real HA, there is no login.
 * - `open`: everybody; the demo outside HA, whose home is invented (e.g. for a phone on the network).
 */
export type RequestGuard = "ingress" | "local" | "open";

export type RequestGuardOptions = {
  /** Runs as an app inside HA, talking to HA through the Supervisor. */
  isAddon: boolean;
  isDemo: boolean;
  /** `HOMEACE_INGRESS_ONLY` is on (the demo app). */
  isIngressOnly: boolean;
};

/** The start log says which guard is on. */
export const REQUEST_GUARD_LOG: Record<RequestGuard, string> = {
  ingress: "Only HA's ingress may reach the UI and the API",
  local: "Only this computer may reach the UI and the API",
  open: "Demo: everybody on the network may reach the UI and the API",
};

/**
 * The guard in front of the UI and the API.
 *
 * @example requestGuard({ isAddon: false, isDemo: true, isIngressOnly: true }) // "ingress"
 */
export function requestGuard({
  isAddon,
  isDemo,
  isIngressOnly,
}: RequestGuardOptions): RequestGuard {
  if (isAddon || isIngressOnly) return "ingress";

  return isDemo ? "open" : "local";
}
