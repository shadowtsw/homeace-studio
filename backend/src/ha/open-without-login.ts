import { StartProblem } from "../common/start-problem";
import type { RequestGuard } from "./request-guard";

/**
 * `HOMEACE_NO_LOGIN_UNSAFE=true`: whoever runs the image without a login says that only this
 * computer reaches its port (compose profile `ha`, the lab). Inside a container HomeAce has to
 * listen on every address and cannot see how Docker publishes the port, so it has to be told. The
 * name says what it costs; it is for tests only and stands in no public text (owner 26.12.2026).
 */
export const NO_LOGIN_UNSAFE_ENV = "HOMEACE_NO_LOGIN_UNSAFE";

/** Addresses that only this computer reaches. */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "::1", "localhost"]);

export const OPEN_WITHOUT_LOGIN_TEXT = {
  refused:
    "HomeAce Studio does not start: it would answer every computer on the network without a login. " +
    "For HomeAce in its own container set HOMEACE_URL to the address you open it under (with " +
    "HA_URL). To test against your HA on this computer only, set HOMEACE_NO_LOGIN_UNSAFE=true and " +
    "publish the port as 127.0.0.1:8099:8099.",
  confirmed:
    "HOMEACE_NO_LOGIN_UNSAFE is on: there is no login, so publish the port to this computer only " +
    "(127.0.0.1:8099:8099)",
} as const;

export type OpenWithoutLoginOptions = {
  guard: RequestGuard;
  /** The address the servers listen on; null for every address (`listen-host.ts`). */
  listenHost: string | null;
  /** NO_LOGIN_UNSAFE_ENV is on. */
  isNoLoginConfirmed: boolean;
};

/**
 * What the start says about a server without a login (decision 01.12., protection a): it may only
 * listen on this computer, or the person who runs it confirms that only this computer reaches it.
 *
 * @returns "refused" when it would be open to the network, "confirmed" when it runs open on the
 *   person's word (a warning in the log, a strip in the UI), null when there is nothing to say.
 */
export function openWithoutLogin({
  guard,
  listenHost,
  isNoLoginConfirmed,
}: OpenWithoutLoginOptions): "refused" | "confirmed" | null {
  if (guard !== "local") return null;
  if (listenHost !== null && LOOPBACK_HOSTS.has(listenHost)) return null;

  return isNoLoginConfirmed ? "confirmed" : "refused";
}

/**
 * The start's check of `openWithoutLogin`.
 *
 * @returns null when there is nothing to say, "confirmed" for a line in the log.
 * @throws StartProblem with OPEN_WITHOUT_LOGIN_TEXT.refused when it would be open to the network.
 */
export function checkOpenWithoutLogin(options: OpenWithoutLoginOptions): "confirmed" | null {
  const answer = openWithoutLogin(options);
  if (answer === "refused") throw new StartProblem(OPEN_WITHOUT_LOGIN_TEXT.refused);

  return answer;
}
