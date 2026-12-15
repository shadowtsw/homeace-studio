// Size guard for source files (guidelines: general/coding.md "file size", stacks/vue.md "components").
//
// Limits: a .vue file 200 lines of template + script (up to the first <style), its <style> block 150 lines
// (a longer one points at a missing child component), a .ts file 300 lines. Data is not limited.
// Files that are over a limit today are listed with their size in scripts/file-sizes-baseline.json:
// - a file over its limit that is not listed fails ("split it"),
// - a listed file that grew fails ("split it first or build elsewhere"),
// - a listed file that shrank only gets a note; --update lowers the entry (or removes it under the limit).
// --update never raises an entry and never adds one: a new entry is written by hand in a clean-up round,
// with a reason.
//
// Usage (from the project root): node scripts/check-file-sizes.mjs [--update]   → exit 1 on a failure

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const LIMITS = { vue: 200, style: 150, ts: 300 };

/** Folders that are checked (core/ stands for its two copies in frontend and backend, which are skipped). */
export const ROOTS = ["frontend/src", "backend/src", "core"];

/**
 * What is not counted, each with its reason. A rule gets a path (forward slashes, from the project root)
 * and answers whether the file is exempt.
 */
export const EXEMPTIONS = [
  {
    // Tests are as long as the cases they list; splitting them would only scatter one subject.
    reason: "tests",
    test: (path) =>
      /(^|\/)__tests__\//.test(path) || /\.(spec|test)\.ts$/.test(path),
  },
  {
    // These are exact copies of core/, which is checked itself (scripts/check-core-copies.mjs).
    reason: "copies of core/",
    test: (path) => path.startsWith("frontend/src/core/") || path.startsWith("backend/src/core/"),
  },
  {
    // The text catalogues (de, en, fr, es, ru) are data: one key per line, no logic to read.
    reason: "locales",
    test: (path) => path.startsWith("frontend/src/locales/"),
  },
  {
    // The invented home of the demo (homes, blueprints, runs, template words) is data, not logic.
    reason: "demo data",
    test: (path) =>
      [
        "demo-blueprints",
        "demo-home",
        "demo-sorting-home",
        "demo-template-words",
        "demo-traces",
      ].some((name) => path === `backend/src/demo/${name}.ts`),
  },
  {
    // Constant tables (icons, message ids, what's-new texts, theme presets) are lists to look up in.
    reason: "constant tables",
    test: (path) =>
      path.startsWith("frontend/src/constants/") ||
      path.startsWith("backend/src/messages/"),
  },
];

export function exemptionOf(path) {
  return EXEMPTIONS.find((rule) => rule.test(path));
}

function filesBelow(root, dir) {
  const full = join(root, dir);
  if (!existsSync(full)) return [];
  const found = [];
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules") found.push(...filesBelow(root, path));
    } else if (/\.(vue|ts)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      found.push(path);
    }
  }
  return found;
}

function lineCount(text) {
  if (text === "") return 0;
  const lines = text.split("\n");
  return text.endsWith("\n") ? lines.length - 1 : lines.length;
}

/** The size of each checked file: { "path": lines, "path.vue#style": lines }. Only entries of a checked kind. */
export function measure(root) {
  const sizes = {};
  for (const dir of ROOTS) {
    for (const path of filesBelow(root, dir).sort()) {
      if (exemptionOf(path)) continue;
      const text = readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
      if (path.endsWith(".vue")) {
        const lines = text.split("\n");
        const firstStyle = lines.findIndex((line) => line.startsWith("<style"));
        sizes[path] = firstStyle === -1 ? lineCount(text) : firstStyle;
        let styleLines = 0;
        let inStyle = false;
        for (const line of lines) {
          if (line.startsWith("<style")) inStyle = true;
          if (inStyle) styleLines++;
          if (inStyle && line.startsWith("</style>")) inStyle = false;
        }
        if (firstStyle !== -1) sizes[`${path}#style`] = styleLines;
      } else {
        sizes[path] = lineCount(text);
      }
    }
  }
  return sizes;
}

export function limitOf(key) {
  if (key.endsWith("#style")) return LIMITS.style;
  return key.endsWith(".vue") ? LIMITS.vue : LIMITS.ts;
}

/**
 * Compares the measured sizes with the list. Returns { errors, notes, lowered } where `lowered` is the
 * list after --update: entries only go down or disappear, none rises, none is added.
 */
export function compare(sizes, baseline) {
  const errors = [];
  const notes = [];
  const lowered = {};

  for (const [key, lines] of Object.entries(sizes)) {
    const limit = limitOf(key);
    const listed = baseline[key];
    if (listed === undefined) {
      if (lines > limit) {
        errors.push(`new file over the limit: split it: ${key} has ${lines} lines (limit ${limit})`);
      }
    } else if (lines > listed) {
      errors.push(
        `grows although too big: split it first or build elsewhere: ${key} was ${listed}, now ${lines} (limit ${limit})`,
      );
      lowered[key] = listed;
    } else if (lines <= limit) {
      notes.push(`${key} is under the limit now (${lines}): remove its entry (--update)`);
    } else {
      if (lines < listed) notes.push(`${key} shrank from ${listed} to ${lines}: lower its entry (--update)`);
      lowered[key] = lines;
    }
  }
  for (const key of Object.keys(baseline)) {
    if (!(key in sizes)) notes.push(`${key} is gone or exempt: remove its entry (--update)`);
  }
  return { errors, notes, lowered };
}

function readBaseline(path) {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")).files : {};
}

function writeBaseline(path, files) {
  const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
  const header = {
    about:
      "Files over the size limits of scripts/check-file-sizes.mjs with their lines today. An entry may only go down (node scripts/check-file-sizes.mjs --update); a new one is added by hand in a clean-up round, with a reason.",
    files: sorted,
  };
  writeFileSync(path, `${JSON.stringify(header, null, 2)}\n`);
}

/** The initial list: every file over its limit, with its size. Used once, by hand (--init). */
export function over(sizes) {
  return Object.fromEntries(Object.entries(sizes).filter(([key, lines]) => lines > limitOf(key)));
}

function main() {
  const root = resolve(fileURLToPath(import.meta.url), "..", "..");
  const baselinePath = join(root, "scripts", "file-sizes-baseline.json");
  const sizes = measure(root);

  if (process.argv.includes("--init")) {
    writeBaseline(baselinePath, over(sizes));
    console.log(`List written: ${Object.keys(over(sizes)).length} entries.`);
    return;
  }

  const { errors, notes, lowered } = compare(sizes, readBaseline(baselinePath));

  if (process.argv.includes("--update")) {
    writeBaseline(baselinePath, lowered);
    console.log(`List updated: ${Object.keys(lowered).length} entries, none raised.`);
  } else {
    for (const note of notes) console.log(`note: ${note}`);
  }
  if (errors.length > 0) {
    console.error("File size check failed (limits: .vue 200, style 150, .ts 300 lines):");
    for (const error of errors) console.error(`  ${error}`);
    process.exit(1);
  }
  console.log(
    `File sizes ok: ${Object.keys(sizes).length} files checked, ${Object.keys(readBaseline(baselinePath)).length} listed as too big.`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
