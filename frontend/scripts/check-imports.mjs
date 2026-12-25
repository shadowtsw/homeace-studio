// One of two identical files: frontend/scripts/check-imports.mjs and
// backend/scripts/check-imports.mjs. Change both; scripts/check-core-copies.mjs fails when they
// differ.
//
// Checks the imports below src/ against the rules in .dependency-cruiser.cjs (layers, no import
// circle at run time; docs/architecture.md → Import rules). Runs at the end of
// `npm run lint:check`. Fails when
// - a rule is broken,
// - dependency-cruiser did not read every source file: with a TypeScript version it does not
//   know, it reads none and still reports "no violations" (seen with TypeScript 7.0),
// - an import has the form `import Name, { type Other } from "…"`: dependency-cruiser takes it
//   for a type-only import and would miss the real one,
// - an import has the form `import { type A, type B } from "…"` (only type names in the braces):
//   dependency-cruiser takes it for type-only, but with verbatimModuleSyntax it stays in the
//   built file as `import "…"`. Write `import type { A, B } from "…"`.
//
// Usage (from frontend/ or backend/): node scripts/check-imports.mjs <tsconfig>

import { readdirSync, readFileSync } from "node:fs";

import { cruise } from "dependency-cruiser";
import extractDepcruiseOptions from "dependency-cruiser/config-utl/extract-depcruise-options";
import extractTSConfig from "dependency-cruiser/config-utl/extract-ts-config";

const SOURCE_DIR = "src";
const CONFIG_FILE = "./.dependency-cruiser.cjs";
const SOURCE_FILE = /\.(ts|vue)$/;
const DECLARATION_FILE = /\.d\.ts$/;
const DEFAULT_WITH_TYPES_ONLY =
  /\bimport\s+[\w$]+\s*,\s*\{\s*(?:type\s+[\w$]+(?:\s+as\s+[\w$]+)?\s*,?\s*)+\}\s*from\b/;

const TYPES_ONLY_IN_BRACES =
  /\bimport\s*\{\s*(?:type\s+[\w$]+(?:\s+as\s+[\w$]+)?\s*,?\s*)+\}\s*from\b/;

const tsConfigFile = process.argv[2];
if (!tsConfigFile) {
  console.error("Usage: node scripts/check-imports.mjs <tsconfig>");
  process.exit(64);
}

/** Every source file below `dir`, with forward slashes, as dependency-cruiser names modules. */
function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = `${dir}/${item.name}`;
    if (item.isDirectory()) return sourceFiles(path);
    return SOURCE_FILE.test(item.name) && !DECLARATION_FILE.test(item.name) ? [path] : [];
  });
}

const options = await extractDepcruiseOptions(CONFIG_FILE);
const { output } = await cruise([SOURCE_DIR], options, undefined, {
  tsConfig: extractTSConfig(tsConfigFile),
});

const problems = [];

for (const violation of output.summary.violations) {
  const circle = violation.cycle
    ? ` (circle: ${violation.cycle.map((step) => step.name).join(" → ")})`
    : "";
  problems.push(`${violation.rule.name}: ${violation.from} → ${violation.to}${circle}`);
}

const files = sourceFiles(SOURCE_DIR);
const read = new Set(output.modules.map((module) => module.source));
const unread = files.filter((file) => !read.has(file));
if (unread.length > 0) {
  const examples = unread.slice(0, 5).join(", ");
  problems.push(
    `not read: ${unread.length} of ${files.length} source files (${examples}). ` +
      "Does dependency-cruiser know this TypeScript version?",
  );
}

for (const file of files) {
  const text = readFileSync(file, "utf8");
  if (DEFAULT_WITH_TYPES_ONLY.test(text)) {
    problems.push(
      `${file}: \`import Name, { type Other } from "…"\` is read as type-only. ` +
        "Write the types as their own `import type` line.",
    );
  }
  if (TYPES_ONLY_IN_BRACES.test(text)) {
    problems.push(
      `${file}: \`import { type A } from "…"\` is read as type-only but stays in the built ` +
        'file. Write `import type { A } from "…"`.',
    );
  }
}

if (problems.length > 0) {
  console.error(`Import rules broken (${CONFIG_FILE}, docs/architecture.md → Import rules):`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(`Import rules ok: ${files.length} source files read.`);
