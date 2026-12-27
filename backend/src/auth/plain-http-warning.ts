import { isIP } from "node:net";

/** Names that only resolve at home (no public domain ends like this). */
const HOME_NAME_ENDINGS = [".local", ".lan", ".home", ".home.arpa", ".internal", ".localdomain"];
const IPV6_BRACKETS = /^\[|\]$/g;

/** IPv4 ranges that never leave a home network, as [first octet, second octet from, to]. */
const HOME_IPV4: readonly (readonly [number, number, number])[] = [
  [10, 0, 255],
  [127, 0, 255],
  [172, 16, 31],
  [192, 168, 168],
  [169, 254, 254],
  // Carrier-grade NAT; also Tailscale, whose tunnel is encrypted
  [100, 64, 127],
];

function isHomeIpv4(address: string): boolean {
  const [first, second] = address.split(".").map(Number);
  return HOME_IPV4.some(([a, from, to]) => first === a && second >= from && second <= to);
}

function isHomeIpv6(address: string): boolean {
  const lower = address.toLowerCase();
  // Loopback, unique local (fc00::/7), link-local (fe80::/10)
  return lower === "::1" || /^f[cd]/.test(lower) || /^fe[89ab]/.test(lower);
}

/**
 * Whether a host name or address stays inside the home network: private and local addresses, a name
 * without a dot (the router's own names) and the endings home networks use.
 *
 * @example isHomeNetworkHost("192.168.1.20") // true
 * @example isHomeNetworkHost("homeace.example.com") // false
 */
export function isHomeNetworkHost(hostname: string): boolean {
  const host = hostname.replace(IPV6_BRACKETS, "").toLowerCase();
  const kind = isIP(host);
  if (kind === 4) return isHomeIpv4(host);
  if (kind === 6) return isHomeIpv6(host);

  return (
    host === "localhost" || !host.includes(".") || HOME_NAME_ENDINGS.some((e) => host.endsWith(e))
  );
}

/**
 * The start log's warning for HOMEACE_URL over plain http outside the home network (decision 15.12.,
 * protection i): https is recommended, not forced, but whoever is on the way could read the session
 * there. Null when there is nothing to warn about.
 *
 * @param ownUrl - `AuthConfig.clientId`.
 */
export function plainHttpWarning(ownUrl: string): string | null {
  const own = new URL(ownUrl);
  if (own.protocol !== "http:" || isHomeNetworkHost(own.hostname)) return null;

  return (
    `HOMEACE_URL uses plain http with an address outside the home network (${own.host}): ` +
    "whoever is on the way can read the login. Put HomeAce behind a reverse proxy with https."
  );
}
