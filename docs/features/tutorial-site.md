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
| Screenshots (PNG, 1280 × 800, light) | in git, next to their page: `site/get-started/images/` (Find your way around); taken by hand from the demo, not recorded when publishing |
| The clips | not in git: `site/public/clips/<name>.mp4` + `<name>.jpg`, recorded by `scripts/recordings.mjs --site` when the site is published |
| Clip scripts, one file per area | `scripts/recordings/` (`index.mjs` lists them; `film.mjs` is the film kit: frames, drawn pointer, clicks, the app's pointer drag, typing, encoding) |
| Clip ↔ script, italics ↔ `en.ts`, *Good to know* readable (a new `{placeholder}` in one of its texts stops the build of the site) | `scripts/check-site.mjs` (+ test), its own workflow `.github/workflows/site-checks.yml` (not in `checks.yml`, so it never holds up an image build) |
| Publishing | `.github/workflows/pages.yml`; which version, if any: `scripts/pages-version.mjs` (+ test) |

## Rules

- **Only what is in Stable.** Beta features stay out until the owner approves them (that is why
  *Good to know* leaves out `sortingEntities`, see `LEFT_OUT` in `good-to-know.data.ts`). A new
  topic needs no entry there: the site is built from the tag of a Stable release, so it shows with that release. Phones are not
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
push to `main` successfully (`on: workflow_run`). By hand it runs as a way out (Run workflow, see
below); never on a push or a schedule.

1. **Decide** (`contents: read`): `scripts/pages-version.mjs` (with its test). After a build it goes on
   only for a successful run of a push to `main` of this repository (the job's `if` checks that first);
   any other run was no release and ends quietly ("Nothing to do"). Such a run is a release:
   `release-plan.mjs` lets it succeed on `main` only for a Stable version whose images exist, and it
   creates the GitHub release (or keeps it, when `config.yaml` changed but the version did not; then
   the same site is published again). The version comes from `homeace-studio/config.yaml` of that
   run's commit. Before 0.17.0: quiet. From 0.17.0 on the release must exist, neither a draft nor a
   pre-release, or the run is **red**: a green run always means a published site (Session 83 review,
   finding 1). By hand a wrong version or one without such a release is an error too.
2. **Build** (`contents: read`, concurrency group `pages-build`): checks out the tag `v<version>`,
   starts `ghcr.io/shadowtsw/homeace-studio-amd64:<version>` with `HOMEACE_DEMO=true`, restarts it
   before every clip (the demo keeps what a clip changes), films each clip with `recordings.mjs --site`
   (an empty clip list is an error), checks with `check-site.mjs --clips` that every clip on a page has
   its `.mp4` and `.jpg`, and builds the site with `npm ci --ignore-scripts` (no install script of a
   site package runs). Nothing from the build run is used: no artifact, no code of a pull request.
3. **Publish** (concurrency group `pages-publish`) holds `pages: write` and `id-token: write` in the
   environment `github-pages` and only publishes.

Concurrency sits on the two jobs, not on the workflow: every finished "Build app images" run on a
branch named `main` starts `pages.yml`, a fork's too, and as a group member such a run could cancel a
waiting real one. A skipped job joins no group. Two groups, so a publish never cancels the next build.

One failing clip stops it all: the first time the site stays offline, later the previous version stays
online. The way out, in this order (the same in `pages.yml` and docs/setup.md → Releases): "Re-run
failed jobs", only on the newest "Tutorial site" run (an older one can put an older site over a newer
one); Run workflow on the tag `v<version>`; on `main` only after a repair of `pages.yml` since the
release (a run on the tag uses the tag's `pages.yml`). Such a repair never switches off Chrome's
sandbox (`--no-sandbox`) without asking the owner first: that removes a protection. The way out exists
only once `pages.yml` is on `main`. Actions are pinned by commit.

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
- A headless browser without a pointing device (Chrome on Linux, as on GitHub; Edge when Windows
  reports no mouse) gives the page `hover: none`, and the app shows its touch layout: every row's
  buttons, shortened names. Every clip then still "passes". `recordings.mjs` therefore starts the
  browser with `--blink-settings` for a fine pointer that can hover (DevTools cannot change `hover`)
  and fails a clip whose page still sees no mouse (Linux probe 2026-12-17).

## Not built yet

The clip step in `pruefen.mjs --stufe alles`. The clip scripts first ran on 2026-12-17 against the
image of 0.17.0-preview.3, locally with Edge (all 25 after repairs). The same day the build job ran in
the lab under Linux (`ubuntu:24.04` with Google Chrome, Node 22 and ffmpeg, the demo as its own
container): all 26 clips, `check-site --clips`, `npm ci --ignore-scripts` and the build green, every
clip frame by frame like on Windows after the mouse fix. Not provable there: Chrome's sandbox on the
runner (in Docker it only starts with `--no-sandbox`); if it fails, repair `pages.yml` on `main` and
run it there (way out, step 3), but switch the sandbox off only after asking the owner. Plan and
decisions: handover `Übergaben/tutorial-seite.md` in
homeace-internals.

The app links the site (0.17.1): a row under "Über HomeAce" and a line on top of "Gut zu wissen"
(`TUTORIAL_URL`, see `docs/ui/layout.md`); the line is no topic, so `LEFT_OUT` stays as it is.

Open from the Session 83 security review and its check of the fixes (2026-12-17,
`Übergaben/0.17-session83-gegenreview-pages-ergebnis.md` in homeace-internals), none a risk for the
first run:

- **7:** the raw input of a run by hand lands in an `::error::` line; print it with `JSON.stringify` or
  strip CR, LF and `%`, with a test for `"0.17.0\n::warning::x"`.
- **8:** a re-run of an old "Build app images" or "Tutorial site" run publishes the older site again;
  also require the version to be the latest release (`gh api repos/<repo>/releases/latest`). Until
  then the way out says: re-run only the newest "Tutorial site" run (check of the fixes, N3).
- **9:** the demo image is found by its tag only; compare its label `org.opencontainers.image.revision`
  with `git rev-parse HEAD` like `build-images.yml`, and bind the port to `127.0.0.1`.
- **11:** Dependabot pull requests for `site/` are built nowhere; `site-checks.yml` could run
  `npm ci --ignore-scripts && npm run build`.
- **12:** the name "Build app images" is guarded by comments only; a test could compare `name:` in
  `build-images.yml`, `workflows:` in `pages.yml` and `UPSTREAM_WORKFLOW`.
- **13:** the `tagName` check in `checkRelease` has no test; add a release `v0.17.1` for version 0.17.0.
- **N2** (check of the fixes): `check-site.mjs --clips` counts an empty file as missing, but only its
  `main()` looks at the size; a unit test for an empty clip file is missing.
