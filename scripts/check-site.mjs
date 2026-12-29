// The tutorial site's checks (docs/features/tutorial-site.md):
//   1. every <Clip name="…"> on a page has a script in scripts/recordings/, and every script is used;
//   2. every italic word on a page is a text of the app (frontend/src/locales/en.ts), so a renamed
//      button shows up here and not on the public page;
//   3. "Good to know" (site/good-to-know.data.ts) can be read from the app's texts, as the build does it.
// With --clips <folder> (after filming, pages.yml): 4. every clip on a page has its <name>.mp4 and
// still <name>.jpg there (site/.vitepress/theme/Clip.vue), so no page goes online with an empty player.
// Run: node scripts/check-site.mjs [--clips <folder>]     Tests: node --test scripts/check-site.test.mjs

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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
        problems.push(`${path}: clip "${name}" has no script in scripts/recordings/`);
      }
    }
    for (const word of italicsOf(markdown)) {
      if (!appTexts.includes(word)) {
        problems.push(`${path}: *${word}* is no text of the app (frontend/src/locales/en.ts)`);
      }
    }
  }
  for (const name of scriptClips) {
    if (!used.has(name)) problems.push(`scripts/recordings/: clip "${name}" is on no page`);
  }
  return problems;
}

/**
 * The clip files the pages need but `hasFile(fileName)` does not find, as problem lines: a filmed
 * clip is <name>.mp4 with its still <name>.jpg.
 */
export function checkClipFiles({ pages, hasFile }) {
  const names = new Set(pages.flatMap(({ markdown }) => clipsOnPage(markdown)));
  return [...names]
    .flatMap((name) => [`${name}.mp4`, `${name}.jpg`])
    .filter((fileName) => !hasFile(fileName))
    .map((fileName) => `clip file ${fileName} is missing or empty`);
}

/**
 * Loads a data file of the site as the build does. Node reads TypeScript by itself, but only finds
 * "./en" as "./en.ts" with this help; so the check needs no installed package.
 */
export async function loadSiteData(file) {
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const isBare = /^\.{1,2}\//.test(specifier) && !/\.\w+$/.test(specifier);
      return nextResolve(isBare ? `${specifier}.ts` : specifier, context);
    },
  });
  try {
    return (await import(pathToFileURL(file).href)).default.load();
  } finally {
    hooks.deregister();
  }
}

/** "Good to know" needs every text whole: a new {placeholder} stops the build of the site. */
export async function checkGoodToKnow(file) {
  try {
    const topics = await loadSiteData(file);
    return topics.length > 0 ? [] : ["site/good-to-know.data.ts: no topics"];
  } catch (error) {
    return [`site/good-to-know.data.ts: ${error.message}`];
  }
}

async function main() {
  const root = resolve(fileURLToPath(import.meta.url), "..", "..");
  const siteDir = join(root, "site");
  const pages = pagesOf(siteDir).map((path) => ({
    path: `site/${path}`,
    markdown: readFileSync(join(siteDir, path), "utf8").replace(/\r\n/g, "\n"),
  }));
  const { CLIPS, WAITING_CLIPS } = await import("./recordings/index.mjs");
  const problems = checkSite({
    pages,
    scriptClips: CLIPS.map((clip) => clip.name),
    appTexts: readFileSync(join(root, "frontend", "src", "locales", "en.ts"), "utf8"),
  });
  problems.push(...(await checkGoodToKnow(join(siteDir, "good-to-know.data.ts"))));
  const clipsAt = process.argv.indexOf("--clips");
  const clipDir = clipsAt === -1 ? null : process.argv[clipsAt + 1];
  if (clipsAt !== -1 && !clipDir) throw new Error("--clips needs the folder of the filmed clips");
  if (clipDir) {
    const hasFile = (fileName) => {
      const path = join(resolve(clipDir), fileName);
      return existsSync(path) && statSync(path).size > 0;
    };
    problems.push(...checkClipFiles({ pages, hasFile }));
  }
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    console.error(`\n${problems.length} problem(s) on the tutorial site.`);
    process.exit(1);
  }
  const files = clipDir ? ", every clip filmed" : "";
  console.log(`Tutorial site: ${pages.length} pages, clips and app texts match${files}.`);
  for (const clip of WAITING_CLIPS)
    console.log(`Waiting, not filmed: ${clip.name} (${clip.waiting})`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
