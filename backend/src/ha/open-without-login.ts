import type { RequestGuard } from "./request-guard";

/**
 * `HOMEACE_LOCAL_ONLY=true`: whoever runs the image without a login says that only this computer
 * reaches its port (compose profile `ha`, the lab). Inside a container HomeAce has to listen on every
 * address and cannot see how Docker publishes the port, so it has to be told.
 */
export const LOCAL_ONLY_ENV = "HOMEACE_LOCAL_ONLY";

/** Addresses that only this computer reaches. */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "::1", "localhost"]);

export const OPEN_WITHOUT_LOGIN_TEXT = {
  refused:
    "HomeAce Studio does not start: it would answer every computer on the network without a login. " +
    "For HomeAce in its own container set HOMEACE_URL to the address you open it under (with " +
    "HA_URL). To test against your HA on this computer only, set HOMEACE_LOCAL_ONLY=true and " +
    "publish the port as 127.0.0.1:8099:8099.",
  confirmed:
    "HOMEACE_LOCAL_ONLY is on: there is no login, so publish the port to this computer only " +
    "(127.0.0.1:8099:8099)",
} as const;

export type OpenWithoutLoginOptions = {
  guard: RequestGuard;
  /** The address the servers listen on; null for every address (`listen-host.ts`). */
  listenHost: string | null;
  /** LOCAL_ONLY_ENV is on. */
  isLocalOnlyConfirmed: boolean;
};

/**
 * What the start says about a server without a login (decision 01.12., protection a): it may only
 * listen on this computer, or the person who runs it confirms that only this computer reaches it.
 *
 * @returns null when there is nothing to say, "confirmed" for a line in the log.
 * @throws Error with OPEN_WITHOUT_LOGIN_TEXT.refused when it would be open to the network.
 */
export function checkOpenWithoutLogin({
  guard,
  listenHost,
  isLocalOnlyConfirmed,
}: OpenWithoutLoginOptions): "confirmed" | null {
  if (guard !== "local") return null;
  if (listenHost !== null && LOOPBACK_HOSTS.has(listenHost)) return null;
  if (!isLocalOnlyConfirmed) throw new Error(OPEN_WITHOUT_LOGIN_TEXT.refused);

  return "confirmed";
}
