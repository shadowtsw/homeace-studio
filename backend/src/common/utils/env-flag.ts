/** Values that switch an on/off environment variable on (`HOMEACE_DEMO`, `HOMEACE_INGRESS_ONLY`). */
export const ENV_FLAG_ON_VALUES: ReadonlySet<string> = new Set(["1", "true", "yes", "on"]);

/**
 * Whether an on/off environment variable is on; case and spaces do not count.
 *
 * @example isEnvFlagOn(" TRUE ") // true
 * @example isEnvFlagOn(undefined) // false
 */
export function isEnvFlagOn(value: string | undefined): boolean {
  return ENV_FLAG_ON_VALUES.has((value ?? "").trim().toLowerCase());
}
