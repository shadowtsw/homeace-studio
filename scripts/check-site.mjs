// The tutorial site's two checks (docs/features/tutorial-site.md):
//   1. every <Clip name="…"> on a page has a script in scripts/recordings.mjs, and every script is used;
//   2. every italic word on a page is a text of the app (frontend/src/locales/en.ts), so a renamed
//      button shows up here and not on the public page.
// Run: node scripts/check-site.mjs        Tests: node --test scripts/check-site.test.mjs

import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Folders of site/ that hold no pages of their own. */
const SKIPPED = new Set(["node_modules", ".vitepress", "public", "dist", "scripts"]);

/** Every Markdown page under the site folder, as paths relative to it (forward slashes). */
export function pagesOf(siteDir) {
  const pages = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIPPED.has(entry.name)) walk(join(dir, entry.name));
      } else if (entry.name.endsWith(".md")) {
        pages.push(relative(siteDir, join(dir, entry.name)).split("\\").join("/"));
      }
    }
  };
  walk(siteDir);
  return pages.sort();
}

/** The names of the <Clip> components on one page. */
export function clipsOnPage(markdown) {
  return [...markdown.matchAll(/<Clip\b[^>]*?\bname="([^"]+)"/g)].map((match) => match[1]);
}

/** The clip names of the CLIPS list in recordings.mjs (each entry starts with `name: "…"`). */
export function clipsInScript(source) {
  const start = source.indexOf("const CLIPS = [");
  if (start < 0) return [];
  const end = source.indexOf("\n];", start);
  const list = source.slice(start, end < 0 ? undefined : end);
  return [...list.matchAll(/^ {4}name: "([^"]+)"/gm)].map((match) => match[1]);
}

/** Text of a page without front matter, code blocks, inline code and HTML tags. */
function proseOf(markdown) {
  return markdown
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`\n]*`/g, "")
    .replace(/<[^>]+>/g, "");
}

/** The italic words of a page (`*…*`, not bold), line breaks inside them read as spaces. */
export function italicsOf(markdown) {
  const prose = proseOf(markdown).replace(/\s*\n\s*/g, " ");
  return [...prose.matchAll(/(?<![*\w])\*(?!\s)([^*]+?)(?<!\s)\*(?![*\w])/g)].map(
    (match) => match[1],
  );
}

/** Compares pages with the clip scripts and the app's texts; returns the problems as lines. */
export function checkSite({ pages, scriptClips, appTexts }) {
  const problems = [];
  const used = new Set();
  for (const { path, markdown } of pages) {
    for (const name of clipsOnPage(markdown)) {
      used.add(name);
      if (!scriptClips.includes(name)) {
        problems.push(`${path}: clip "${name}" has no script in scripts/recordings.mjs`);
      }
    }
    for (const word of italicsOf(markdown)) {
      if (!appTexts.includes(word)) {
        problems.push(`${path}: *${word}* is no text of the app (frontend/src/locales/en.ts)`);
      }
    }
  }
  for (const name of scriptClips) {
    if (!used.has(name)) problems.push(`scripts/recordings.mjs: clip "${name}" is on no page`);
  }
  return problems;
}

function main() {
  const root = resolve(fileURLToPath(import.meta.url), "..", "..");
  const siteDir = join(root, "site");
  const pages = pagesOf(siteDir).map((path) => ({
    path: `site/${path}`,
    markdown: readFileSync(join(siteDir, path), "utf8").replace(/\r\n/g, "\n"),
  }));
  const problems = checkSite({
    pages,
    scriptClips: clipsInScript(readFileSync(join(root, "scripts", "recordings.mjs"), "utf8")),
    appTexts: readFileSync(join(root, "frontend", "src", "locales", "en.ts"), "utf8"),
  });
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    console.error(`\n${problems.length} problem(s) on the tutorial site.`);
    process.exit(1);
  }
  console.log(`Tutorial site: ${pages.length} pages, clips and app texts match.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
