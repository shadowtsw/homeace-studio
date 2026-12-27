import type { NextFunction, Request, Response } from "express";

/**
 * What the browser may load and run for HomeAce in its own container (decision 01.12., protection e).
 * Only there: inside HA the app is shown in HA's frame and stays exactly as it is.
 *
 * - Scripts and workers only from HomeAce itself: no inline script, no eval, no icon pack scripts
 *   of HA (those are left out in the container anyway).
 * - Styles inline too: Vue writes `style` attributes, the code editor adds its own style elements.
 * - connect-src also https: and http:, because a blueprint link is fetched by the browser itself
 *   (fetchBlueprint.ts, without cookies); everything else goes to 'self'.
 * - frame-ancestors 'none': no other page may show HomeAce in a frame and slip clicks under it.
 */
export const CONTAINER_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https: http:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export const CONTAINER_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Content-Security-Policy": CONTAINER_CSP,
  // For browsers that do not know frame-ancestors
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  // Links out (GitHub, HA) do not carry HomeAce's address and path along
  "Referrer-Policy": "same-origin",
};

/** Middleware: every answer of HomeAce in its own container carries CONTAINER_SECURITY_HEADERS. */
export function securityHeaders(_request: Request, response: Response, next: NextFunction): void {
  for (const [name, value] of Object.entries(CONTAINER_SECURITY_HEADERS)) {
    response.setHeader(name, value);
  }
  next();
}
