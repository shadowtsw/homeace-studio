// Records the short clips for the README and the tutorial site from a running demo.
//
//   1. Start the demo (see screenshots.mjs), e.g. on port 3100.
//   2. README:  node scripts/recordings.mjs [--url http://localhost:3100/] [--out docs/images]
//                 [--mp4-out <folder>] [--locale en] [--only name,name]
//      Site:    node scripts/recordings.mjs --site <folder> [--url …] [--only name,name]
//      List:    node scripts/recordings.mjs --list   (every clip name, one per line)
//
// README mode writes <name>.gif into --out for the clips marked `readme` and, with --mp4-out,
// <name>.mp4 there too (posts: sharper and smaller than a GIF; keep them out of the repo).
// Site mode films every clip and writes <name>.mp4 and its still <name>.jpg into the folder; the
// Pages workflow puts them into the site, never into git. Needs ffmpeg on the PATH.
//
// How: clicks, the slider and drags are the page's own events, sent to whatever lies under a drawn
// pointer (a headless browser draws no pointer and no drag image). That keeps a recording free of the
// browser's own drag handling, which holds a drag open between frames. A screenshot takes longer than a frame lasts, so pointer
// movement is filmed frame by frame (stop motion, every frame the same length) and only waiting uses
// real time, so the app's own fades and slides keep their pace.
//
// The demo keeps what a clip changes (a new automation, a sorted device): restart it before a
// second run. The clip scripts live in scripts/recordings/ (index.mjs lists them).

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { argument, click, evaluate, open, startBrowser } from "./devtools.mjs";
import { createFilm, createHand, encode, POINTER_SCRIPT, VIEW } from "./recordings/film.mjs";
import { CLIPS } from "./recordings/index.mjs";

const DEBUG_PORT = 9334;

const appUrl = argument("--url", "http://localhost:3100/");
const siteDir = argument("--site", "");
const outDir = resolve(argument("--out", "docs/images"));
const mp4Dir = argument("--mp4-out", "");
const locale = argument("--locale", "en");
const only = argument("--only", "").split(",").filter(Boolean);

/** Where each file goes in this mode. */
function targetsOf() {
  if (siteDir) return { mp4Dir: resolve(siteDir), stillDir: resolve(siteDir) };
  return { gifDir: outDir, mp4Dir: mp4Dir ? resolve(mp4Dir) : "" };
}

/** The clips of this run: the README's own, or all for the site; `--only` narrows it down. */
function clipsOfRun() {
  const ofMode = siteDir ? CLIPS : CLIPS.filter((clip) => clip.readme);
  if (only.length === 0) return ofMode;
  const unknown = only.filter((name) => !ofMode.some((clip) => clip.name === name));
  if (unknown.length > 0) throw new Error(`No such clip in this mode: ${unknown.join(", ")}`);
  return ofMode.filter((clip) => only.includes(clip.name));
}

async function main() {
  if (process.argv.includes("--list")) {
    console.log(CLIPS.map((clip) => clip.name).join("\n"));
    return;
  }
  const targets = targetsOf();
  for (const dir of Object.values(targets)) if (dir) mkdirSync(dir, { recursive: true });
  const clips = clipsOfRun();
  const { page, stop } = await startBrowser({
    debugPort: DEBUG_PORT,
    windowSize: `${VIEW.width},${VIEW.height}`,
  });
  try {
    console.log(`${clips.length} clip(s) of ${appUrl} → ${siteDir || outDir}`);
    for (const clip of clips) {
      await open(page, { appUrl, view: clip.view, locale, stored: clip.stored, keepMotion: true });
      // The big tidy-up card would take the eye; folded it is one quiet line.
      await click(page, ".cleanup-hint button", "Later");
      await clip.prepare(page);
      await evaluate(page, POINTER_SCRIPT);
      const film = createFilm(page);
      await film.frame(700); // a calm first look before anything moves
      await clip.record(createHand(page, film));
      await film.wait(1200);
      await film.frame(1500); // the result stays a moment before the clip starts over
      encode(film.frames, clip, targets);
    }
    page.close();
  } finally {
    await stop();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
