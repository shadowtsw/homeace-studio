// What an older HA cannot do is left out of the HA check, and said so. Never silently: on the release
// named in SINCE and on every newer one, the same gap makes the check red.

/**
 * The oldest HA release each of these is known to work on (tried with this check, so the real start
 * may be earlier).
 */
export const SINCE = {
  /** Targets with an `exclude` block; before, HA refuses to save the automation. */
  targetExclude: "2026.11",
  /** Triggers and conditions that integrations bring along, in the block catalog. */
  newBlocks: "2026.11",
  /** Fields of these with the selector "automation_behavior" (each, first, all …). */
  automationBehavior: "2026.11",
  /**
   * The device class in the options dialog of a template binary sensor (HA's template
   * config_flow.py); before, HA takes it only when the helper is created. Not left out: the check
   * expects it locked before and changeable from this release on.
   */
  binaryDeviceClassOptions: "2026.5",
  /**
   * `visible` on blueprint inputs and sections; before, HA refuses such a file on save. Not left
   * out: the check expects that refusal before and the whole way from this release on.
   */
  blueprintVisible: "2026.11",
};

/** "2026.12.0b3" → 202612 */
function releaseNumber(version) {
  const [year, month] = version.split(".").map((part) => Number.parseInt(part, 10));

  if (!Number.isInteger(year) || !Number.isInteger(month)) {
    throw new Error(`"${version}" is no HA version`);
  }
  return year * 100 + month;
}

/** Whether `version` ("2025.8.0", "2026.12.0b3") comes before the release `since` ("2026.11"). */
export function isOlderThan(version, since) {
  return releaseNumber(version) < releaseNumber(since);
}

/**
 * The list of what is left out on this HA.
 *
 * @returns `add(what, since)` leaves something out; it throws when this HA is new enough to have it.
 *   `items` are the sentences for the summary.
 */
export function createLeftOut(version) {
  const items = [];

  function add(what, since) {
    if (!isOlderThan(version, since)) {
      throw new Error(`${what}: HA ${since} and newer have it, this is HA ${version}`);
    }
    items.push(`${what} (HA ${version} is older than ${since})`);
  }

  return { add, items };
}
