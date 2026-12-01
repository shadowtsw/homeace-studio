import { HttpStatus, Logger } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

import { INGRESS_PROXY_ADDRESS } from "./ha.constants";

/** Node listens on IPv4 and IPv6 at once and reports an IPv4 caller as "::ffff:172.30.32.2". */
const IPV4_IN_IPV6_PREFIX = /^::ffff:/i;

/** Refused addresses named in the log; more than these would only fill it. */
const MAX_LOGGED_ADDRESSES = 20;

/**
 * Whether a connection comes from HA's ingress.
 *
 * @param address - The address of the socket, never of a header like X-Forwarded-For: anybody can
 *   write that one.
 * @example isIngressAddress("::ffff:172.30.32.2") // true
 */
export function isIngressAddress(address: string | undefined): boolean {
  return address?.replace(IPV4_IN_IPV6_PREFIX, "") === INGRESS_PROXY_ADDRESS;
}

/**
 * Middleware that refuses everybody but HA's ingress, for the UI and the API alike. HA's login is in
 * front of ingress only, and only ingress may say which HA user is behind a request. Each refused
 * address is logged once, so a home where ingress comes from elsewhere is recognized.
 */
export function createIngressOnly(
  logger = new Logger("IngressOnly"),
): (request: Request, response: Response, next: NextFunction) => void {
  const loggedAddresses = new Set<string>();

  return (request, response, next) => {
    const address = request.socket.remoteAddress;

    if (isIngressAddress(address)) {
      next();
      return;
    }

    const shownAddress = address ?? "unknown address";
    if (!loggedAddresses.has(shownAddress) && loggedAddresses.size < MAX_LOGGED_ADDRESSES) {
      loggedAddresses.add(shownAddress);
      logger.warn(
        `Refused a connection from ${shownAddress}: only ingress (${INGRESS_PROXY_ADDRESS}) is allowed`,
      );
    }

    response.sendStatus(HttpStatus.FORBIDDEN);
  };
}
