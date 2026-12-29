import { HttpStatus, Logger } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

import { logText } from "../common/utils/log-text";
import { headerText, OWN_FETCH_SITES, READING_METHODS } from "../ha/local-only";

/** Refusals named in the log; more than these would only fill it. */
const MAX_LOGGED_REFUSALS = 20;
/** Letters, digits, dots, hyphens, underscores (names in a Docker network), a port, IPv6 brackets. */
const HOST_CHARACTERS = /^[A-Za-z0-9._\-:[\]]+$/;
/** A header value in the log is cut here: it comes from outside. */
const MAX_LOGGED_VALUE_LENGTH = 100;

/** What the browser shows; the log says more (the address HomeAce is set up for). */
export const OWN_ADDRESS_REFUSAL = {
  host:
    "HomeAce Studio does not answer under this address. Open it under the address it is set up " +
    "for (HOMEACE_URL); the container log names both.",
  origin: "HomeAce Studio only takes changes from its own page.",
} as const;

export type OwnAddressCheck = {
  /** HOMEACE_URL as `AuthConfig.clientId` gives it, e.g. "https://home.example/homeace/". */
  ownUrl: string;
  host: string | undefined;
  method: string;
  origin: string | undefined;
  /** The Sec-Fetch-Site header. */
  fetchSite: string | undefined;
};

/**
 * Why a request is refused, or null when it may pass (decision 01.12., protections c and d):
 * - "host": the browser asked under another name than HOMEACE_URL's. A web page can let its own name
 *   point to HomeAce (DNS rebinding) and would then read it as its own; under the real name it
 *   cannot.
 * - "origin": a change (any method but GET, HEAD, OPTIONS) from another page than HomeAce's own. The
 *   two halves of the session already stop it; this is the second lock. Without Origin only a
 *   request of no page at all (a script) or of the same site passes.
 *
 * @example ownAddressRefusal({ ownUrl: "http://nas:8099/", host: "evil.example:8099", … }) // "host"
 */
export function ownAddressRefusal({
  ownUrl,
  host,
  method,
  origin,
  fetchSite,
}: OwnAddressCheck): keyof typeof OWN_ADDRESS_REFUSAL | null {
  const own = new URL(ownUrl);
  // Only what a browser writes into Host: a name or address and a port, no "user@" or path
  if (!host || !HOST_CHARACTERS.test(host)) return "host";
  const asked = URL.canParse(`${own.protocol}//${host}`)
    ? new URL(`${own.protocol}//${host}`)
    : null;
  if (asked?.host !== own.host) return "host";
  if (READING_METHODS.has(method)) return null;

  if (origin === undefined) {
    return fetchSite === undefined || OWN_FETCH_SITES.has(fetchSite) ? null : "origin";
  }
  const page = URL.canParse(origin) ? new URL(origin) : null;

  return page?.origin === own.origin ? null : "origin";
}

/** A header value for the log: quoted and masked like every foreign text (logText), and cut. */
function shown(value: string | undefined): string {
  return value === undefined ? "none" : logText(value, MAX_LOGGED_VALUE_LENGTH);
}

/**
 * Middleware for HomeAce in its own container, in front of everything (UI files too). Each refusal
 * is logged once with its reason, so a wrong HOMEACE_URL or a proxy that changes the Host header is
 * found in the log at once.
 *
 * @param ownUrl - `AuthConfig.clientId`.
 */
export function createOwnAddressGuard(
  ownUrl: string,
  logger = new Logger("OwnAddress"),
): (request: Request, response: Response, next: NextFunction) => void {
  const own = new URL(ownUrl);
  const logged = new Set<string>();

  const logOnce = (key: string, line: string): void => {
    if (logged.has(key) || logged.size >= MAX_LOGGED_REFUSALS) return;
    logged.add(key);
    logger.warn(`${line} (logged once)`);
  };

  return (request, response, next) => {
    const host = headerText(request.headers.host);
    const origin = headerText(request.headers.origin);
    const refusal = ownAddressRefusal({
      ownUrl,
      host,
      method: request.method,
      origin,
      fetchSite: headerText(request.headers["sec-fetch-site"]),
    });
    if (refusal === null) {
      next();
      return;
    }

    if (refusal === "host") {
      logOnce(
        `host ${host}`,
        `Refused a request for host ${shown(host)}: HomeAce only answers under "${own.host}" ` +
          `(HOMEACE_URL). Open ${ownUrl}; behind a reverse proxy, pass the Host header on`,
      );
    } else {
      logOnce(
        `origin ${origin}`,
        `Refused a change from ${shown(origin)}: only HomeAce's own page (${own.origin}) may ` +
          "change something",
      );
    }
    response.status(HttpStatus.FORBIDDEN).type("text/plain").send(OWN_ADDRESS_REFUSAL[refusal]);
  };
}
