# Tutorial site

The public tutorial on GitHub Pages: `https://shadowtsw.github.io/homeace-studio/`. It lives on short
clips and a few sentences per task, in English. Built with VitePress from `site/`; it is not part of
the app and not part of the add-on image.

## Where what lives

| What | Where |
| --- | --- |
| Pages (Markdown) | `site/index.md`, `site/get-started/`, one folder per area of the sidebar: `organize/`, `automations/`, `blueprints/`, `scenes/`, `devices/`, `keep-an-eye/`, `undo/`, `make-it-yours/` |
| Settings, menu, search, footer with the version | `site/.vitepress/config.ts` |
| HomeAce colours on VitePress's theme | `site/.vitepress/theme/homeace.css` (values of the theme Standard in `frontend/src/styles/tokens.css`) |
| `<Clip name="…" label="…">` | `site/.vitepress/theme/Clip.vue` |
| *Good to know*, read from the app's texts | `site/good-to-know.data.ts` + `site/good-to-know.md` |
| Content Security Policy in every page | `site/scripts/csp.mjs`, runs after `vitepress build` |
| The clips | not in git: `site/public/clips/<name>.mp4` + `<name>.jpg`, recorded by `scripts/recordings.mjs --site` when the site is published |
| Clip scripts, one file per area | `scripts/recordings/` (`index.mjs` lists them; `film.mjs` is the film kit: frames, drawn pointer, clicks, the app's pointer drag, typing, encoding) |
| Clip ↔ script and italics ↔ `en.ts` | `scripts/check-site.mjs` (+ test), its own workflow `.github/workflows/site-checks.yml` (not in `checks.yml`, so it never holds up an image build) |
| Publishing | `.github/workflows/pages.yml`; which version, if any: `scripts/pages-version.mjs` (+ test) |

## Rules

- **Only what is in Stable.** Beta features stay out until the owner approves them (that is why
  *Good to know* leaves out `sortingEntities`, see `LEFT_OUT` in `good-to-know.data.ts`). Phones are not
  advertised; texts name results, never how something is built.
- **English only**; button names exactly as in `frontend/src/locales/en.ts`, in italics (*Save to HA*).
  More languages only when users ask; a language is one entry in `locales` of the config and a folder.
- **Every guide page:** the title is a task, then a clip, one to three sentences, at most one
  *Good to know* box, links to related pages. Where a task can be done by dragging, dragging is shown
  first: drag and drop is the main feature of the site. A second task on a page gets its own `##`
  section, like *Check another button* in `automations/remote-buttons.md`. Only exception with two
  clips: `devices/schedule.md` (owner 2026-12-17; the first clip alone looked as if only grouped
  times were possible, the second gives one day its own times).
- **A UI change that a page shows changes that page in the same commit**, like the wiki. A new function
  brings its page, as it brings its click case.
- **Clips:** MP4 (H.264) for the site, GIF only for the README. The whole app, one action per clip,
  5–12 s, light or dark fixed per clip. Recorded only from the demo's invented home, never from a real HA.
- **Nothing from other servers** on the site: no scripts, fonts, images, videos or badges from elsewhere
  (the README's "Add repository" badge is a plain link here). No tracking, no cookies.

## Clip behaviour

`Clip.vue` reserves the room (1280 × 800), shows the still picture first and loads nothing before the clip
is on screen (`preload="none"`). It plays while at least half of it is visible and stops when scrolled
away. With "reduce motion" set on the device it never starts by itself: still picture and a play button.
A browser that refuses to play just keeps the still picture. While writing locally (`npm run dev`) a clip
that is not there yet shows a note instead.

## Security

- **Content Security Policy** as `<meta http-equiv>`, because GitHub Pages sets no headers of our own:
  everything only from the site itself; the few inline scripts VitePress writes (dark mode before the
  first paint, site data) are allowed by their SHA-256 hash, computed at build time by `csp.mjs`, so a
  VitePress update needs no hand work. The meta form cannot forbid framing; harmless here, the site has
  no buttons that change anything.
- **Vite is pinned to 6.4.x by `overrides`** in `site/package.json`. VitePress 1.6.4 brings Vite 5, whose
  dev server has known holes (a web page open in the same browser could read from the dev server, and
  more, all of them only while `npm run dev` runs). VitePress 1.6.4 builds fine with Vite 6.4.6;
  `npm audit` is clean. Drop the override when a stable VitePress brings a fixed Vite itself.
- Never start the dev server with `--host`: it would be reachable from the network.

## Build and look locally

```bash
cd site
npm ci
npm run dev                                    # http://localhost:5173/homeace-studio/, clips missing
HOMEACE_VERSION=0.16.3 npm run build           # .vitepress/dist, with the policy in every page
npm run preview
```

Lockfile with npm 10 like the app (`npx -y npm@10.9.9 install --package-lock-only --ignore-scripts`).

## Publishing

`pages.yml` starts on its own after a Stable release: when "Build app images" has finished a run of a
push to `main` successfully (`on: workflow_run`). By hand it runs as a way out (Run workflow on `main` or
a tag `v*`, with the version); never on a push or a schedule.

1. **Decide** (`contents: read`): `scripts/pages-version.mjs` (with its test). After a build it goes on
   only for a successful run of a push to `main` of this repository (the job's `if` checks that first);
   the version comes from `homeace-studio/config.yaml` of that run's commit, and its GitHub release must
   exist, neither a draft nor a pre-release, X.Y.Z from 0.17.0 on. Anything else ends quietly ("Nothing
   to do"), because a successful run on `main` need not have published anything. By hand a wrong
   version or one without such a release is an error.
2. **Build** (`contents: read`): checks out the tag `v<version>`, starts
   `ghcr.io/shadowtsw/homeace-studio-amd64:<version>` with `HOMEACE_DEMO=true`, restarts it before every
   clip (the demo keeps what a clip changes), films each clip with `recordings.mjs --site`, runs
   `check-site.mjs` and builds the site. Nothing from the build run is used: no artifact, no code of a
   pull request.
3. **Publish** holds `pages: write` and `id-token: write` in the environment `github-pages` and only
   publishes.

One failing clip stops it all: the first time the site stays offline, later the previous version stays
online. The way out is the start by hand (docs/setup.md → Releases). Actions are pinned by commit.

## Clip scripts

- Each clip starts from a fresh demo; `prepare(page)` gets there unfilmed, `record(hand)` films the task.
- The app drags with its own pointer events (`useDragSession.ts`), so `hand.drag` sends pointerdown,
  pointermove with the button held and pointerup; HTML drag events reach nothing. The app draws its own
  chip at the pointer, so a clip shows no label of its own.
- Match by the English texts of `en.ts` or by data attributes of the components. A renamed text breaks
  the clip, and the check fails the publishing run.
- A clip with `waiting: "reason"` is not filmed and not expected on a page; `check-site.mjs` lists it.
  Today: none (`share-blueprint-light` films the demo blueprint "Movie night" since 2026-12-16).
- What the demo cannot show stays out of the clip and its label: no live button press (the demo fires
  no events), no *Like my HA* (it needs Home Assistant around the page).
- `hand.centerOf` scrolls a match outside the window into it first and waits for the scroll events
  (a menu closes on scrolling); a pointer event outside the window reaches nothing, and a drag there
  passed without an error while the clip showed nothing (17.12.2026: move-step, make-blueprint).
- A click on a disabled button does nothing, as in a browser; sent to the button's text it would
  still arrive and do what no one can (17.12.2026: *Like my HA* switched the theme to Standard).
- Match a button by its place, not by its word alone: a Preview build has a *Preview* badge in the
  top bar, which `clickOn("button", "Preview")` found before the scene's own button.
- `--fail-shots <folder>` keeps a picture of the page when a clip fails.

## Pitfalls

- A script that starts `vitepress preview` as a child process must not leave its output in a pipe
  nobody reads (`stdio: "ignore"`): the full pipe stopped the server, and the script hung before its
  browser started (11.12.2026).
- `en.ts` is imported by the data loader; it may only import types (`import type`), otherwise the site
  build would need the app's aliases.
- `on: release` would not fire for our releases: `build-images.yml` creates the GitHub release with
  `github.token`, and GitHub starts no workflow from events of that token (only `workflow_dispatch` and
  `repository_dispatch` are exempt). Hence `on: workflow_run` (17.12.2026, owner "Ja, automatisch").
- `workflow_run` only fires when `pages.yml` is on the default branch `main`, so the site must be in
  the release commit. It also fires for every completed run, failed ones included: the conclusion and
  the other conditions are checked in the job's `if` and again in `pages-version.mjs`.
- The name "Build app images" is the key in `pages.yml`: renaming that workflow silently stops the
  site. Both files say so at the name.

## Not built yet

The clip step in `pruefen.mjs --stufe alles`. The clip scripts first ran on 2026-12-17 against the
image of 0.17.0-preview.3, locally with Edge (all 25 after repairs); the first run on Linux with Chrome
is the publishing run. Plan and decisions: handover `Übergaben/tutorial-seite.md` in
homeace-internals.
