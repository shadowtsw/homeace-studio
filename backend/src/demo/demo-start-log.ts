const BYTES_PER_MB = 1024 * 1024;

/**
 * The demo's start line on what keeps it small and closed: Node's heap limit (the demo app sets
 * `NODE_OPTIONS`; without it Node allows thousands of MB) and whether the Supervisor gave a token
 * (a second sign of running inside HA, `ha/request-guard.ts`). Never the token itself.
 *
 * @example demoStartLog({ heapLimitBytes: 300 * 1024 * 1024, hasSupervisorToken: true })
 * // "Demo: heap limit 300 MB, Supervisor token set"
 */
export function demoStartLog({
  heapLimitBytes,
  hasSupervisorToken,
}: {
  heapLimitBytes: number;
  hasSupervisorToken: boolean;
}): string {
  const heapMb = Math.round(heapLimitBytes / BYTES_PER_MB);
  const token = hasSupervisorToken ? "set" : "not set";

  return `Demo: heap limit ${heapMb} MB, Supervisor token ${token}`;
}
