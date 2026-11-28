import { isDemoMode } from "./demo.constants";

/**
 * Makes every API answer of the demo wait, so every place that waits shows (and a missing loading
 * indicator stands out). Only together with demo mode: a real add-on never runs it.
 */
export const DEMO_DELAY_ENV = "HOMEACE_DEMO_DELAY_MS";

/** More would make the app look broken instead of slow. */
export const DEMO_DELAY_MAX_MS = 70_000;

/**
 * The delay for each API answer in ms; 0 unless demo mode is on and a whole number of ms is set.
 */
export function demoDelayMs({
  demo,
  delay,
}: {
  demo: string | undefined;
  delay: string | undefined;
}): number {
  if (!isDemoMode(demo)) return 0;

  const value = Number((delay ?? "").trim());

  if (!Number.isInteger(value) || value <= 0) return 0;

  return Math.min(value, DEMO_DELAY_MAX_MS);
}
