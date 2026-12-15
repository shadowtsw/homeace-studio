// Copied from core/blueprints/import/haVersion.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * Home Assistant versions as a blueprint names them (`homeassistant: min_version`) and as HA names
 * its own ("2026.12.2"). HA itself compares them with AwesomeVersion; this reads the forms HA's
 * releases have: year.month, an optional patch, then an optional pre-release (a dev build, a beta
 * "b2" or a release candidate "rc1"). Anything else is unreadable and compares to nothing
 * (0.17.0, Fund 27).
 */

/** A pre-release comes before the release it leads to, a dev build before a beta. */
const STAGE_ORDER: Readonly<Record<string, number>> = { ".dev": 0, b: 1, rc: 2, "": 3 };

const VERSION = /^(\d{4})\.(\d{1,2})(?:\.(\d{1,3}))?(?:(\.dev|b|rc)(\d{1,12}))?$/;

/** The numbers to compare in order: year, month, patch, stage, stage number; null when unreadable. */
function partsOf(version: string): number[] | null {
  const match = VERSION.exec(version.trim());
  if (!match) return null;
  const [, year, month, patch = "0", stage = "", stageNumber = "0"] = match;
  return [Number(year), Number(month), Number(patch), STAGE_ORDER[stage] ?? 0, Number(stageNumber)];
}

/**
 * Below zero when `a` is the older version, above zero when it is the newer one, zero when they
 * are the same; null when one of them cannot be read.
 *
 * @example compareHaVersions("2026.4.0", "2025.8.0") // 1
 * @example compareHaVersions("2026.1.0b2", "2026.1.0") // -1
 */
export function compareHaVersions(a: string, b: string): number | null {
  const left = partsOf(a);
  const right = partsOf(b);
  if (!left || !right) return null;
  for (let index = 0; index < left.length; index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
}

/**
 * The blueprint names a newer Home Assistant than the one running: HA saves it, but refuses to
 * use it. False when either version is missing or unreadable (no hint is better than a wrong one).
 */
export function needsNewerHa({
  minVersion,
  haVersion,
}: {
  minVersion: string;
  haVersion: string | null;
}): boolean {
  if (!minVersion || !haVersion) return false;
  const order = compareHaVersions(minVersion, haVersion);
  return order !== null && order > 0;
}
