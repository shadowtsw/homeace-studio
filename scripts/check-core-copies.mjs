// Checks that frontend/src/core/ and backend/src/core/ are exact copies of core/ (see
// core-copies.mjs), so the browser and the backend always check with the same rules. Also checks
// that the two copies of scripts/check-imports.mjs (frontend/ and backend/) are the same file.
//
// Usage (from the project root): node scripts/check-core-copies.mjs   → exit 1 on a difference

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expectedCopies, filesBelow, PROJECT_ROOT, shown } from "./core-copies.mjs";

/**
 * Files that exist once per side and must stay the same: each side runs its own copy from its
 * own folder (the image builds frontend/ and backend/ separately), so there is no shared place
 * for them.
 */
const TWINS = [["frontend/scripts/check-imports.mjs", "backend/scripts/check-imports.mjs"]];

const problems = [];
const twinProblems = [];

for (const target of expectedCopies()) {
  const present = new Set(filesBelow(target.dir));

  for (const [file, content] of target.contents) {
    const path = join(target.dir, file);
    if (!present.has(file)) problems.push(`missing: ${shown(path)}`);
    // Line endings may differ on Windows checkouts; the text itself may not
    else if (normalized(readFileSync(path, "utf8")) !== normalized(content)) {
      problems.push(`differs from core/: ${shown(path)}`);
    }
  }
  for (const file of present) {
    if (!target.contents.has(file)) problems.push(`not in core/: ${shown(join(target.dir, file))}`);
  }
}

for (const twins of TWINS) {
  const missing = twins.filter((file) => !existsSync(join(PROJECT_ROOT, file)));
  for (const file of missing) twinProblems.push(`missing: ${file}`);
  if (missing.length > 0) continue;

  const [first, second] = twins.map((file) =>
    normalized(readFileSync(join(PROJECT_ROOT, file), "utf8")),
  );
  if (first !== second) twinProblems.push(`not the same: ${twins.join(" and ")}`);
}

function normalized(text) {
  return text.replace(/\r\n/g, "\n");
}

if (problems.length > 0) {
  console.error("The copies of core/ are out of date. Run: node scripts/sync-core.mjs");
  for (const problem of problems) console.error(`  ${problem}`);
}
if (twinProblems.length > 0) {
  console.error("Files that must be the same on both sides differ. Make them the same by hand:");
  for (const problem of twinProblems) console.error(`  ${problem}`);
}
if (problems.length > 0 || twinProblems.length > 0) process.exit(1);
console.log("The copies of core/ match.");
