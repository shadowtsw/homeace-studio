import { DEMO_ENV, isDemoMode } from "../demo/demo.constants";
import { HA_ENV } from "../ha/ha.constants";
import { isSupervisorTokenSet } from "../ha/request-guard";
import { AUTH_ENV, CALLBACK_PATH } from "./auth.constants";

/** The login's addresses, checked once at start. */
export type AuthConfig = {
  /** HomeAce's own address with a trailing slash; HA's OAuth client ID. */
  clientId: string;
  /** Where HA sends the browser back to; always below the client ID, so HA needs no extra page. */
  redirectUri: string;
  /** HA's login page as the browser opens it. */
  haPublicUrl: string;
  /** HA as the server reaches it, for the code exchange. */
  haUrl: string;
  /** HomeAce is opened over https: the cookies get `Secure`. */
  isSecure: boolean;
};

export type ResolveAuthConfigOptions = {
  homeaceUrl: string | undefined;
  haPublicUrl: string | undefined;
  haUrl: string | undefined;
};

const ALLOWED_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:"]);
const TRAILING_SLASHES = /\/+$/;

/**
 * An address from the environment, strictly: only http(s), a host, no user, password, query or
 * fragment. Unlike a blueprint's source link nothing is stripped: a wrong value stops the start, so
 * the person who set it sees it at once.
 *
 * @throws Error naming the variable when the value is not such an address.
 */
export function strictBaseUrl({ name, value }: { name: string; value: string }): URL {
  const problem = `${name} must be a plain http(s) address like http://192.168.1.20:8099`;
  if (!URL.canParse(value)) throw new Error(`${problem} (got something that is no address)`);

  const url = new URL(value);
  const isPlain =
    ALLOWED_PROTOCOLS.has(url.protocol) &&
    url.hostname !== "" &&
    url.username === "" &&
    url.password === "" &&
    url.search === "" &&
    url.hash === "";
  if (!isPlain) throw new Error(`${problem}, without user, password, "?" or "#"`);

  return url;
}

/**
 * The login's addresses, or null when HOMEACE_URL is not set: then there is no login (the app inside
 * HA, the demo, local development) and nothing about them changes.
 *
 * @example
 * resolveAuthConfig({ homeaceUrl: "http://nas:8099", haPublicUrl: undefined, haUrl: "http://ha:8123" })
 * // { clientId: "http://nas:8099/", redirectUri: "http://nas:8099/api/auth/callback", … }
 */
export function resolveAuthConfig({
  homeaceUrl,
  haPublicUrl,
  haUrl,
}: ResolveAuthConfigOptions): AuthConfig | null {
  const ownValue = homeaceUrl?.trim();
  if (!ownValue) return null;

  const haValue = haUrl?.trim();
  if (!haValue) throw new Error("HOMEACE_URL needs HA_URL as well");

  const own = strictBaseUrl({ name: "HOMEACE_URL", value: ownValue });
  const ha = strictBaseUrl({ name: "HA_URL", value: haValue });
  const haPublic = strictBaseUrl({ name: "HA_PUBLIC_URL", value: haPublicUrl?.trim() || haValue });

  // A path is fine (HomeAce below a reverse proxy's folder); the client ID always ends in "/"
  const clientId = `${own.origin}${own.pathname.replace(TRAILING_SLASHES, "")}/`;

  return {
    clientId,
    redirectUri: `${clientId}${CALLBACK_PATH}`,
    haPublicUrl: `${haPublic.origin}${haPublic.pathname.replace(TRAILING_SLASHES, "")}`,
    haUrl: `${ha.origin}${ha.pathname.replace(TRAILING_SLASHES, "")}`,
    isSecure: own.protocol === "https:",
  };
}

/**
 * The login's addresses from the environment. Inside HA (Supervisor token) and in the demo there is
 * no login, whatever HOMEACE_URL says: the app there stays exactly as it is.
 *
 * @param readEnv - Reads one environment value (ConfigService.get in the app).
 */
export function authConfigFromEnv(
  readEnv: (name: string) => string | undefined,
): AuthConfig | null {
  const isInsideHa = isSupervisorTokenSet(readEnv(HA_ENV.supervisorToken));
  const isDemo = isDemoMode(readEnv(DEMO_ENV));
  if (isInsideHa || isDemo) return null;

  return resolveAuthConfig({
    homeaceUrl: readEnv(AUTH_ENV.homeaceUrl),
    haPublicUrl: readEnv(AUTH_ENV.haPublicUrl),
    haUrl: readEnv(HA_ENV.url),
  });
}

/** HA's own login page for the browser, which brings it back to HomeAce with this state. */
export function authorizeUrl({ config, state }: { config: AuthConfig; state: string }): string {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    state,
  });

  return `${config.haPublicUrl}/auth/authorize?${query.toString()}`;
}
