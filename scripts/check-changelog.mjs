// Checks that the changelog has a section for the version in config.yaml, for the normal app and for
// the Preview. The release job (build-images.yml) turns "## <version>" into the release notes, but only
// after the images are built: without the section HA would already offer the update while the tag and
// the GitHub release are missing. This check runs with the other checks, before any image.
//
// Usage (from the project root): node scripts/check-changelog.mjs   → exit 1 when a section is missing

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const APPS = ["homeace-studio", "homeace-studio-preview"];
const VERSION_LINE = /^version: *"([^"]+)"/m;

/** The lines of "## <version>" up to the next section, as the release job reads them (awk). */
function sectionOf({ changelog, version }) {
  const lines = changelog.split(/\r?\n/);
  const start = lines.indexOf(`## ${version}`);
  if (start < 0) return null;

  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  return (end < 0 ? rest : rest.slice(0, end)).filter((line) => line.trim() !== "");
}

const problems = [];
for (const app of APPS) {
  const config = readFileSync(join(PROJECT_ROOT, app, "config.yaml"), "utf8");
  const version = VERSION_LINE.exec(config)?.[1];
  if (!version) {
    problems.push(`${app}/config.yaml: no version`);
    continue;
  }
  const changelog = readFileSync(join(PROJECT_ROOT, app, "CHANGELOG.md"), "utf8");
  const section = sectionOf({ changelog, version });
  if (!section) problems.push(`${app}/CHANGELOG.md: no section "## ${version}"`);
  else if (!section.length) problems.push(`${app}/CHANGELOG.md: the section "## ${version}" is empty`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("Each app's changelog has a section for its version.");
