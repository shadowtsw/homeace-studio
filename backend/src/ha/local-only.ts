import { isIP } from "node:net";

import { HttpStatus } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

const LOCALHOST = "localhost";
const IPV6_BRACKETS = /^\[|\]$/g;
/** Requests that only read; every endpoint that changes something uses another method. */
export const READING_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);
/** Values of Sec-Fetch-Site a page of HomeAce Studio, or no page at all, sends. */
export const OWN_FETCH_SITES: ReadonlySet<string> = new Set(["same-origin", "none"]);

const REFUSAL = {
  host: "HomeAce Studio has no login here, so it only opens under localhost or an IP address.",
  origin: "HomeAce Studio only takes changes from its own page.",
} as const;

/** "http://localhost:8099/x" → its URL; null for "null" and anything else that is no address. */
function parseUrl(text: string): URL | null {
  return URL.canParse(text) ? new URL(text) : null;
}

/**
 * Whether the browser asked for localhost or an IP address. A web page can let its own name point to
 * this computer (DNS rebinding) and then read everything here; it cannot do that with these.
 *
 * @param host - The Host header.
 */
export function isLocalHost(host: string | undefined): boolean {
  const hostname = parseUrl(`http://${host ?? ""}`)?.hostname.replace(IPV6_BRACKETS, "");
  if (!hostname) return false;

  return hostname === LOCALHOST || isIP(hostname) !== 0;
}

export type IsOwnPageOptions = {
  host: string | undefined;
  origin: string | undefined;
  /** The Sec-Fetch-Site header. */
  fetchSite: string | undefined;
};

/**
 * Whether a request comes from HomeAce Studio's own page or from no page at all (a script). Browsers
 * name the page behind every change in Origin; it must be the very address that was asked, port
 * included, since another service on this computer differs only there.
 */
export function isOwnPage({ host, origin, fetchSite }: IsOwnPageOptions): boolean {
  if (origin === undefined) return fetchSite === undefined || OWN_FETCH_SITES.has(fetchSite);

  const page = parseUrl(origin);

  return page !== null && page.host === parseUrl(`${page.protocol}//${host ?? ""}`)?.host;
}

/** The single value of a header; a repeated header is never one of ours. */
export function headerText(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value.join(", ") : value;
}

/**
 * Middleware for running against a real HA outside of it (development, local tests), where no login
 * is in front: web pages the browser has open must neither read nor change anything.
 */
export function localOnly(request: Request, response: Response, next: NextFunction): void {
  const { host } = request.headers;

  if (!isLocalHost(host)) {
    response.status(HttpStatus.FORBIDDEN).type("text/plain").send(REFUSAL.host);
    return;
  }

  const isOwn = isOwnPage({
    host,
    origin: headerText(request.headers.origin),
    fetchSite: headerText(request.headers["sec-fetch-site"]),
  });

  if (!READING_METHODS.has(request.method) && !isOwn) {
    response.status(HttpStatus.FORBIDDEN).type("text/plain").send(REFUSAL.origin);
    return;
  }

  next();
}
