/**
 * Where HomeAce runs, as the backend says it (`backend/src/surroundings/surroundings.ts`).
 */
export const PLACE = {
  /** The app inside HA. */
  app: "app",
  /** The demo app inside HA: an invented home without rights in HA. */
  demoApp: "demoApp",
  /** Its own container next to HA, with a login; HA's page is not around it. */
  container: "container",
  /** The demo outside HA (local demo, screenshots). */
  demo: "demo",
  /** Against a real HA without a login: development and tests on this computer. */
  local: "local",
} as const;
export type Place = (typeof PLACE)[keyof typeof PLACE];

/** HA is older than HomeAce needs, both as HA writes versions ("2025.7.4"). */
export type OutdatedHa = { version: string; minVersion: string };

/** What only the own container needs to know. */
export type ContainerFacts = {
  /** HA as this browser opens it, without a trailing slash; http or https only. */
  haUrl: string;
  /** The folder with everything HomeAce keeps itself; HA's backups do not know it. */
  dataFolder: string;
  /** Null when HA is new enough or had not answered yet. */
  outdatedHa: OutdatedHa | null;
};

/** The one answer to "where does HomeAce run, and what is there?". */
export type Surroundings = {
  /** Null while nothing (or nothing known) was answered. */
  place: Place | null;
  /** Started open without a login on HOMEACE_NO_LOGIN_UNSAFE (tests only). */
  isNoLoginUnsafe: boolean;
  /** Null everywhere but in the own container. */
  container: ContainerFacts | null;
};
