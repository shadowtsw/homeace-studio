// Puts a Content Security Policy into every built page: "load only from this site".
//
//   node scripts/csp.mjs [dist folder]     (runs after `vitepress build`, see package.json)
//
// GitHub Pages sets no headers of our own, so the policy comes as <meta http-equiv>, right after
// <meta charset>, before any script. VitePress writes a few small inline scripts (dark mode before
// the first paint, site data); each one is allowed by its own SHA-256 hash, every other inline
// script is not. Limit of the meta form: it cannot forbid framing (frame-ancestors), which is
// harmless here because the site has no buttons that change anything.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const dist = resolve(process.argv[2] ?? ".vitepress/dist");
const INLINE_SCRIPT = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
const CHARSET = /<meta charset="utf-8">/i;

function htmlFiles(folder) {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return name.endsWith(".html") ? [path] : [];
  });
}

function policy(scriptHashes) {
  return [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.join(" ")}`.trim(),
    // Vue sets style attributes (sizes, positions); styles from other servers stay blocked
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "media-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join("; ");
}

const files = htmlFiles(dist);
if (files.length === 0) throw new Error(`No pages in ${dist}: build first.`);

for (const file of files) {
  const html = readFileSync(file, "utf8");
  if (html.includes('http-equiv="Content-Security-Policy"')) continue;
  if (!CHARSET.test(html)) throw new Error(`${file}: no <meta charset> to put the policy after.`);

  const hashes = new Set();
  for (const [, body] of html.matchAll(INLINE_SCRIPT)) {
    if (body.trim() === "") continue;
    const hash = createHash("sha256").update(body, "utf8").digest("base64");
    hashes.add(`'sha256-${hash}'`);
  }

  const meta = `<meta http-equiv="Content-Security-Policy" content="${policy([...hashes])}">`;
  writeFileSync(file, html.replace(CHARSET, (charset) => `${charset}\n    ${meta}`));
}

console.log(`Content Security Policy set in ${files.length} pages.`);
