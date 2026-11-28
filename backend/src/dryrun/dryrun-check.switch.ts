/**
 * The trace counter-check of the dry run (Probelauf Paket 3) exists only in test builds.
 *
 * In the repo this is always `false`; a test (dryrun-check.switch.spec.ts) fails otherwise, and the
 * release workflow builds from the repo. Only `node scripts/build-addon.mjs --dryrun-check` sets it
 * to `true`, and only in the copied sources of that one build. With `false`, nothing of the check is
 * set up at all.
 */
export const DRYRUN_CHECK = false;
