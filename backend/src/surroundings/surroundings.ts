import type { RequestGuard } from "../ha/request-guard";

/**
 * Where HomeAce runs:
 * - `app`: the app inside HA, opened through HA's sidebar.
 * - `demoApp`: the demo app inside HA; an invented home without rights in HA.
 * - `container`: its own container next to HA, with a login (HOMEACE_URL).
 * - `demo`: the demo outside HA (local demo, screenshots).
 * - `local`: against a real HA without a login, for development and tests on this computer.
 */
export const PLACE = {
  app: "app",
  demoApp: "demoApp",
  container: "container",
  demo: "demo",
  local: "local",
} as const;
export type Place = (typeof PLACE)[keyof typeof PLACE];

/** HA is older than HomeAce needs, both as HA writes versions ("2025.7.4"). */
export type OutdatedHa = { version: string; minVersion: string };

/** What only the own container needs to know: there HA's page is not around HomeAce. */
export type ContainerFacts = {
  /** HA as the browser opens it (HA_PUBLIC_URL, checked at start), without a trailing slash. */
  haUrl: string;
  /** The folder with everything HomeAce keeps itself; HA's backups do not know it. */
  dataFolder: string;
  /** Null when HA is new enough or has not answered yet. */
  outdatedHa: OutdatedHa | null;
};

/** The one answer to "where does HomeAce run, and what is there?" for the UI. */
export type Surroundings = {
  place: Place;
  /**
   * Started open without a login on HOMEACE_NO_LOGIN_UNSAFE (tests on this computer): the UI shows a
   * strip at the top. Only yes or no, nothing about addresses or ports.
   */
  noLoginUnsafe: boolean;
  /** Null everywhere but in the own container. */
  container: ContainerFacts | null;
};

const PLACE_BY_GUARD: Record<RequestGuard, Place> = {
  ingress: PLACE.app,
  login: PLACE.container,
  local: PLACE.local,
  open: PLACE.demo,
};

/**
 * The place, from what the start worked out already: who may reach HomeAce, and the demo app.
 *
 * @example placeOf({ guard: "ingress", isDemoAddon: true }) // "demoApp"
 */
export function placeOf({
  guard,
  isDemoAddon,
}: {
  guard: RequestGuard;
  isDemoAddon: boolean;
}): Place {
  return isDemoAddon ? PLACE.demoApp : PLACE_BY_GUARD[guard];
}
