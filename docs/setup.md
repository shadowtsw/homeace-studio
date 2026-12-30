# Setup

## Local development against a real HA

1. Copy `.env.example` to `.env` in the project root and fill in `HA_URL` and `HA_TOKEN`
   (HA profile → Security → Long-lived access tokens). `.env` is git-ignored.
2. Node.js 22 or newer (has a built-in `WebSocket`, so the POC scripts need no packages).

## Local test environment (outside Home Assistant)

Test a change the way the app runs, before a release: one server for UI and API on port 8099, the AI
access (MCP) on 8098.

- **Without Docker:** `node scripts/local.mjs --demo` (invented home) or `node scripts/local.mjs`
  (your HA from `.env`). Installs missing packages, builds both parts, starts the backend with the
  built UI. `--skip-build` starts the last build again.
- **With Docker:** `docker compose --profile demo up --build` or `docker compose --profile ha up --build`
  (`compose.yaml`). Builds the same image as the release workflow, from the repo root.

Against your HA both really change things, like the installed app; extras go to `data/overlay.json`.
Open http://localhost:8099.

There is no login outside HA, so against your HA:

- `local.mjs`, `npm run start:dev` and the compose profile `ha` only answer this computer (127.0.0.1,
  `backend/src/ha/listen-host.ts`). The demo stays open to the network, e.g. for a phone.
- Only `localhost` and IP addresses are answered, and changes only from the app's own page
  (`backend/src/ha/local-only.ts`), so no web page in the browser can read or change your home. Scripts
  without an `Origin` header work as before.
- The image sets `HOST=0.0.0.0`, since Docker's port mapping decides there: publish it as
  `127.0.0.1:8099:8099`, never as `8099:8099`. The image cannot see how the port is published, so
  without a login it does not start unless `HOMEACE_NO_LOGIN_UNSAFE=true` says that only this
  computer reaches it (the compose profile `ha` and `scripts/ha-check` set it, both with the port on
  127.0.0.1; `backend/src/ha/open-without-login.ts`). The page then shows a strip at the top that it
  runs without a login. For tests only; the switch stands in no public text.
- `HA_TOKEN_FILE` can name a file that holds the token instead of `HA_TOKEN` (a Docker secret); not
  both (`backend/src/ha/ha-token-file.ts`).

With `HOMEACE_URL` (HomeAce's address as the browser opens it, e.g. `http://192.168.1.20:8099`) the
backend asks for a login with Home Assistant instead ([features/docker-login.md](features/docker-login.md));
`HA_PUBLIC_URL` is HA's address for the browser when it differs from `HA_URL`. HomeAce then only
answers under the address of `HOMEACE_URL`.

## Demo mode (no Home Assistant needed)

With `HOMEACE_DEMO=true` the backend uses an invented home kept in memory (`backend/src/demo/`):
nested folders, automations and scripts with all common block types, scenes, helpers, folder colors.
Everything works (move, rename, edit, save, create, delete), nothing is saved, a restart resets it.
`HA_URL` and `HA_TOKEN` are not needed and the real overlay file is not touched.

The fake HA behind it (`backend/src/demo/fake-ha/`) answers like the real one wherever a difference
once hid an error. Since 0.17.3 that includes disabled automations and scripts (`fake-ha/set-up.ts`,
measured on HA 2026.12.3): a disabled one has no state and `automation/config` / `script/config` do not
find it (the file still has it), `automation.trigger` starts nothing and the script's own service is
gone; enabled again it is "unavailable" with `restored` until `automation.reload` (with `id`: only
that one), `script.reload` (refuses `id`) or a save of its config. When the real HA turns out to behave
differently from the fake, change the fake in the same step and add the case to
`fake-ha/set-up.spec.ts` or its neighbours.

The invented home has upper limits (`DEMO_LIMITS` in `backend/src/demo/demo.constants.ts`: 500
entries, 200 folders per kind, 100 areas, 100 labels, 1,000 items per overlay list, 1,000 version
histories with the oldest trash dropping out) and sizes, counted as JSON length: 32 KB per saved
automation, script or scene, 2 MB for the whole overlay, 16 MB for all versions (beyond it the oldest
trash, then the oldest versions of the saved entry drop out; its newest stays). Blueprints: 50 files per
kind (overwriting one always works), 32 KB of YAML each, and 100 version histories of own blueprints
(beyond it the one changed longest ago drops out). Beyond them the API answers `409 DEMO_LIMIT_REACHED`
and changes nothing; the log names each kind once until a restart. They stop a script from growing the
home in memory; a visitor never gets near them (the home starts with 224 entries). Request bodies have
100 KB at most (`API_BODY_LIMIT`, set in `main.ts`); the blueprint routes take more
(`BLUEPRINT_BODY_LIMIT`).

`HOMEACE_INGRESS_ONLY=true` lets only HA's ingress in (`backend/src/ha/request-guard.ts`), as in the
real app. The demo app sets it (see "Demo app" below); together with `HOMEACE_DEMO` it also turns the
app into the demo app (`DEMO_ADDON`): the "DEMO" mark, no AI access. A `SUPERVISOR_TOKEN` counts as a
second sign for both, should the flag ever be lost; it only ever closes, never opens. The local demo
has neither, so it stays open to the network (the start log warns) and keeps the AI access for
screenshots and the robot's probes.

```bash
cd frontend && npm install && npm run build
cd ../backend && npm install && npm run build
HOMEACE_DEMO=true PORT=3100 STATIC_DIR=../frontend/dist node dist/main.js   # http://localhost:3100
```

For frontend work, `HOMEACE_DEMO=true npm run start:dev` plus `npm run dev` in `frontend/` works too.
In PowerShell set the variable with `$env:HOMEACE_DEMO = "true"` first.

### README screenshots and clips

`node scripts/screenshots.mjs` takes the pictures in `docs/images/` from a running demo on port 3100
(`--url`, `--out` to change). It drives the installed Edge or Chrome headless through the DevTools
protocol, so it needs no extra package; `BROWSER_PATH` points to another browser. The pictures only
ever show the demo home, never real data. `--locale de` takes them in another language (for posts,
with `--out` outside the repo), `--with-posts` adds the pictures meant only for posts, `--only a.png,b.png`
takes just those.

`node scripts/recordings.mjs` records the short clips (drag into a flow, scene editor, sort into a
folder) as GIFs into `docs/images/`, and with `--mp4-out <folder>` also as MP4 for posts. It needs
ffmpeg on the PATH. The clips change the demo (a new automation, a sorted device), so take the
screenshots first and restart the demo before recording again.

Both share `scripts/devtools.mjs` (start the browser, click, open the app). Pitfalls found on the way:

- Edge starts extensions, updates and sync next to the page; after about 15 s every screenshot then
  waits seconds to minutes. The quiet start options in `devtools.mjs` prevent that.
- A frontend build under a Windows short path (`C:\Users\ABCDEF~1\…`) loads Vue twice and the page stays
  blank ("reading '_s'"); build the demo from a long path.
- Clips are filmed in stop motion (each pointer step one frame of fixed length), because a screenshot
  takes longer than a frame lasts. Drags and clicks are the page's own events under a drawn pointer.
- Every script needs a debug port of its own: `startBrowser()` refuses a port where a browser already
  answers, since it would otherwise drive and close someone else's browser. Every command has a time
  limit, and a script that ends early takes its browser along (found by its profile folder, never
  by port). `open()` waits for the page itself, not a fixed time.

### HA check

`node scripts/ha-check/run.mjs` tests the app against a new HA version before it is released
([recipes.md](recipes.md#ha-release-check)). It starts a throwaway HA (the current beta by default) with
the demo integration and the app built from this working tree, both in Docker. Then it fills HA with a
small test home and runs the quick checks of [ha-compatibility.md](ha-compatibility.md) through the
app's API, plus a few flows in the UI. There it also clicks (`ui-clicks.mjs`): every value applied
untouched, every entry of every block menu, every kind of block added once. At the end it looks in
HA's log for commands HA refused, since the app may swallow such an answer. Exit code 1 means a check
failed.

On an older HA (the app supports 2025.8 and newer) some of this does not exist yet, e.g. targets with
`exclude`. `older-ha.mjs` knows since which release each of them works. Before it, the gap is left out,
listed at the end, and the result is yellow ("Not everything checked, the rest is green", exit code 0).
From that release on, the same gap is red.

```bash
node scripts/ha-check/run.mjs                 # HA beta, app from the working tree
node scripts/ha-check/run.mjs --ha 2026.12.0  # another HA image tag (stable, a version)
node scripts/ha-check/run.mjs --image <tag>   # an app image built before, no build
node scripts/ha-check/run.mjs --down          # remove containers, volumes and network
node scripts/ha-check/blueprint-schema.mjs --ha beta  # HA's blueprint schema against the gate, no HA started
```

Every run starts from scratch. Afterwards both keep running to look around: HA on
http://localhost:8124 (user `ha-check`, password `ha-check-throwaway`), the app on
http://localhost:8199. It needs Docker and Node.js 22+, and the UI part needs Edge or Chrome (via
`devtools.mjs`). Not covered: HA user (ingress headers), Supervisor and icon packs.

## POC step 1: nested categories

```bash
node --env-file=.env poc/categories-test.mjs            # read-only: lists existing categories per scope
node --env-file=.env poc/categories-test.mjs --write    # creates, renames, deletes test categories
node --env-file=.env poc/categories-test.mjs --keep     # same, but keeps them to look at in the HA UI
node --env-file=.env poc/categories-test.mjs --cleanup  # deletes leftover test categories
```

Test categories always start with `HomeAce-Test`; nothing else is changed. The script tests all four scopes
(`automation`, `script`, `scene`, `helpers`): names with one and two `/`, listing, renaming a nested path, and
whether HA refuses duplicate names.

## POC step 6a: what the editor must support

```bash
node --env-file=.env poc/automation-inventory.mjs   # counts trigger, condition, action types (read-only)
node --env-file=.env poc/editor-schema-probe.mjs    # descriptions HA offers for the editor (read-only)
```

## Backend

```bash
cd backend
npm install
npm run start:dev        # http://localhost:3000/api/entries, reads ../.env
npm run lint:check
npm test
npm run build
```

The add-on image will build with `node:22` (npm 10). After changing dependencies, regenerate the lockfile with
npm 10, otherwise `npm ci` in the image fails:

```bash
npx -y npm@10.9.9 install --package-lock-only --ignore-scripts
npx -y npm@10.9.9 ci --dry-run --ignore-scripts
```

## Frontend

```bash
cd frontend
npm install
npm run dev              # http://localhost:5173, proxies /api to the backend on :3000
npm run lint:check
npm test
npm run build
```

Start the backend first (`cd backend && npm run start:dev`). Moving entries writes the overlay to
`data/overlay.json` in the project root (git-ignored); `OVERLAY_FILE` in `.env` changes that. The same npm 10 lockfile rule applies to
`frontend/package-lock.json`. `create-vue` sets `engines.node` to `^22.18.0 || >=24.12.0`; older local
Node 24 versions only print a warning.

## Releases

Releases follow **lines**: a line is a minor version (`0.15`) and has one branch, `release/0.15`. The normal
app (Stable) and the Preview each show one line; the Preview runs the same line as Stable or the next one,
never an older one (see Branches below). Raising `version` in `homeace-studio/config.yaml` or in
`homeace-studio-preview/config.yaml` on `main` or on a release branch starts
`.github/workflows/build-images.yml` or `.github/workflows/build-preview.yml`. `scripts/release-plan.mjs`
decides what the workflow does:

- **On the release branch of the version's line** (0.15.7 and 0.15.7-preview.1 on `release/0.15`,
  0.16.0-preview.3 on `release/0.16`): the checks, then both images from this very commit,
  `ghcr.io/shadowtsw/homeace-studio-<arch>:<version>` or `ghcr.io/shadowtsw/homeace-studio-preview-<arch>:<version>`,
  with the commit in the label `org.opencontainers.image.revision`. HA does not see them yet.
- **On `main` nothing is built.** When both images of the version exist, come from one commit and `main`
  contains that commit, the workflow publishes them: the tag `v<version>` at the built commit, and for the
  normal app also `latest` and a GitHub release whose notes are the section `## <version>` of
  `homeace-studio/CHANGELOG.md` in that commit. When an image is missing, the workflow stops.
- **A version of another line is not built** on a release branch (a fix of the normal app merged forward into
  `release/0.16` builds nothing there), and **a published version is never built again**: when an image of
  the version exists from another commit, the workflow stops. Raise the version instead.

The checks (`.github/workflows/checks.yml`) are lint, tests and build of frontend and backend, the same once
more without Wasm SIMD (a CPU without SSE4.1, like some HA machines), the Preview's config and both changelogs,
the demo app's rights guard (`scripts/check-demo-config.mjs` with its tests),
the tests of the release plan and of the container image's tags, and that `frontend/src/core/` and `backend/src/core/` are exact copies of
`core/` (`scripts/check-core-copies.mjs`, see [recipes.md](recipes.md#shared-code-in-core)), and the size guard
(`scripts/check-file-sizes.mjs`, see below). They also run on
every push to `main` and `next` and on every pull request, Dependabot's included (`.github/dependabot.yml`:
weekly npm updates, grouped; monthly actions and the Node base image).

**Size guard.** `scripts/check-file-sizes.mjs` (with its test) keeps files small: a `.vue` file 200 lines of
template + script, its `<style>` block 150, a `.ts` file 300 (also `core/`). Tests, the copies of `core/`, locales,
the demo home's data tables and `constants/` are exempt, each with its reason in the script. Files that are over
today are on `scripts/file-sizes-baseline.json` with their lines: an unlisted file over the limit fails, a listed
one that grows fails, one that shrank only gets a note. `node scripts/check-file-sizes.mjs --update` lowers
entries (and removes those under the limit), never raises one; a new entry is written by hand in a clean-up round,
with a reason. It also runs in `pruefen` before a run.

**Lint rules.** On top of the presets, the linters check rules the coding guidelines ask for. In the frontend,
oxlint (`frontend/.oxlintrc.json`) checks the script code and ESLint (`frontend/eslint.config.ts`, block
`app/guideline-rules`) the templates; a rule runs in one of them, never in both (`eslint-plugin-oxlint` switches
off in ESLint what oxlint checks). The backend has ESLint only (`backend/eslint.config.mjs`). `core/` is checked
by both sides through its copies. An error fails `lint:check`; a warning is printed and marks old code that a
clean-up round still has to rebuild by hand (new code keeps to the rule anyway).

**Import rules.** `lint:check` ends on both sides with `node scripts/check-imports.mjs <tsconfig>`
(dependency-cruiser, a devDependency): the layers, no import circle at run time, no file that no
other file imports. Rules, sketches and pitfalls: [architecture.md](architecture.md#import-rules). It
takes a few seconds and runs in the image build too.

| Rule | Frontend | Backend | Guideline |
| --- | --- | --- | --- |
| `eqeqeq` (script), `vue/eqeqeq` (template) | error | error | Always `===` and `!==` |
| `vue/attributes-order` | error | – | Conditions first on an element; `npx eslint --fix` sorts |
| `@typescript-eslint/no-explicit-any` | error (preset) | error | Avoid `any`, use `unknown` and narrow it |
| `no-nested-ternary` | warning (4 old places + 1 test) | error | No nested ternaries: `if` or a lookup object |
| `max-depth` 3 | warning | warning | Nesting inside a function at most 2 levels; 3 is the start (7 old places) |
| `@typescript-eslint/no-non-null-assertion` (tests not checked yet) | warning (5 old places) | error | No `!` unless the value is provably set |
| `no-implicit-coercion` (script), `vue/no-implicit-coercion` (template) | warning (18 old places + 1 test) | warning (3 old places) | No `!!`, no `+text`: say what is checked |

**No clock in tests.** The image runs every test while other builds may share the CPU: a test of 0.5 s
took 5.9 s there. A test never asserts a time (`expect(ms).toBeLessThan(…)`); it proves the mechanism
instead (a spy that the parser never ran, a counter, the option that switches the slow path off) and is
counter-checked once with the protection switched off. Times are measured in the lab. The time limit per
test is 30 s in both runners (`testTimeout`); it only catches a test that hangs.

Write the highlights for "Was ist neu" in `frontend/src/constants/whatsNew.ts` (3–6 points in plain words,
every UI language; a test fails when the new version has none). A local image (`BUILD_VERSION=local`)
shows the newest highlights, so `docker compose --profile demo up --build` previews them.

In the release commit of a normal version, run `node scripts/sync-demo-addon.mjs` after the version and the
CHANGELOG: the demo app gets the same version and changelog (it runs the same image), and the rights guard
fails until it has them. (The folder arrives with Stable 0.16.2, see "Demo app" below.)

The same commit brings `ROADMAP.md` up to date: every normal version has its place under "Released" (a minor
version its own line, patches one shared line such as "0.17.1 – 0.17.3"), and what is released leaves "Ideas for
later". Nothing is written there before its release.

Push the version change only together with its CHANGELOG section. HA reads the versions from `main` and shows
an update at once, so the images come first:

1. Push the release commit to the release branch of its line (`release/0.15`). The workflow builds the
   images; HA still sees the old version.
2. Check the published images (both architectures, the label `org.opencontainers.image.revision`).
3. Move `main` forward to a commit that contains the release commit: the release commit itself, or the newest
   release branch after the fix was merged into it. The workflow publishes; HA now shows the update, and the
   download works right away.

The packages on ghcr.io must be public (GitHub → profile → Packages → package → Package settings → Change
visibility).

**Container image** (for HomeAce in its own container, [docker.md](docker.md)). When `main` publishes a version
from 0.18.0 on, the job "Container image" of the same workflow puts its two app images under one name, so Docker
picks the architecture by itself (`scripts/container-image.mjs` with its test). Nothing is built, it is the very
image of the app.

| | Name | Tags |
| --- | --- | --- |
| Stable | `ghcr.io/shadowtsw/homeace-studio` | `0.18.1`, `0.18`, `latest` |
| Preview | `ghcr.io/shadowtsw/homeace-studio-preview` | `0.18.0-preview.1` only, never `latest` |

- Where it comes from can be checked: the build provenance of both images comes along, and the job adds a signed
  attestation of its own (`gh attestation verify oci://<name>:<version> --repo shadowtsw/homeace-studio`).
- An older run started again writes its full version only, so `latest` and `0.18` never go back.
- The job runs after the app is published. When it is red, the app is out all the same: repeat it with "Re-run
  failed jobs". For Stable the tutorial site waits for a green run.
- Each of the two names is a package of its own: make it public once, after its first run. GitHub does not take the
  visibility over from the repository.
- See what it would do without pushing: `node scripts/container-image.mjs --channel stable --version <x> --owner
  shadowtsw --dry-run` (both app images of the version must be published). To try the push itself, use a registry on
  this computer (`--registry localhost:<port>`).

**Tutorial site.** Before every release, look at the workflow "Tutorial site checks"
(`.github/workflows/site-checks.yml`) on the release commit. It only reports and never holds up a build, so a
red run is easy to miss: when it is red, the tutorial page it names is fixed in the same release (owner
2026-12-15, see [features/tutorial-site.md](features/tutorial-site.md)). After a Stable release the workflow
"Tutorial site" (`.github/workflows/pages.yml`) starts on its own once "Build app images" has finished on
`main`, films the clips and publishes the site. Then check: its job "Publish to GitHub Pages" is green, and
the footer of the site says "Shows HomeAce Studio <version>". A green run always means a published site.
When it has not started within about 15 minutes after "Build app images", or is red, the way out, in this
order:

1. "Re-run failed jobs" on the red run (same event, same version), and only on the newest "Tutorial site"
   run: re-running an older one can put an older site over a newer one.
2. Actions → Tutorial site → Run workflow on the tag `v<version>`, with the version.
3. Run workflow on `main` only when `pages.yml` itself was repaired after the release: a run on the tag
   uses the tag's `pages.yml`. Such a repair never switches off Chrome's sandbox (`--no-sandbox`)
   without asking the owner first: that removes a protection.

The way out exists only once `pages.yml` is on `main`. A red "Build app images" run is repeated with
"Re-run": it stays a push and starts the site. Started anew with "Run workflow" it does not count; then
start the site by hand. Renaming "Build app images" silently stops the site.

### Branches

| Branch | Holds | Gets |
| --- | --- | --- |
| `release/0.15` | one line: its normal versions (0.15.6, 0.15.7 …) and, while the Preview runs this line, its Preview versions | fixes and release commits only |
| `release/0.16` | the next line, from the day it goes into the Preview (branched off `next`) | fixes and release commits only |
| `next` | the version after the Preview's line, collected piece by piece | finished pieces, each after the checks and one approval |
| `feat/…`, `fix/…`, `docs/…` | one piece of work | merged into `next` (features) or into the oldest release branch that has the bug (fixes) |
| `main` | what HA shows: the versions in both `config.yaml` | moves forward only after the images are checked; never builds |

- **Versions:** a new feature comes with the next minor (`0.16.0`) and goes into the Preview first
  (`0.16.0-preview.1`, `.2` …). A fix of the normal app is a patch (`0.15.7`); visible repairs and
  improvements of the UI are fixes too.
- **At most two versions ahead of the normal app:** the Preview (one ahead) and `next` (two ahead). A third
  one is worked on only on its own branch, only when it touches no essential part the other two still change,
  and only on top of what the normal app has released; it comes onto `next` when `next` becomes its version.
- **Fixes go forward only:** first onto the oldest line that has the bug, then merged into the newer release
  branch and into `next` (`release/0.15` → `release/0.16` → `next`), never back, so no feature slips into an
  older line.
- **A release branch lives while its line is the normal app's or the Preview's.** Then it is frozen: no more
  fixes; the branch stays, and the tags mark every released commit.
- `main`, `next` and the release branches are protected on GitHub: no force push, no deletion.

### Preview channel

`homeace-studio-preview/` is a second app, **HomeAce Studio Preview** (slug `homeace_studio_preview`),
built from the same sources. It holds only what differs: `config.yaml`, `DOCS.md`, `CHANGELOG.md` and the
icons; `node scripts/build-addon.mjs --channel preview` assembles it from `homeace-studio/` plus these
files. `scripts/check-preview-config.mjs` (part of the checks) fails when its `config.yaml` differs from the
normal one in anything but name, version, slug, description, image and panel title, so the Preview never
asks HA for more access. It also compares `translations/` (names of the options in HA), which both
folders carry in the same form. `scripts/check-changelog.mjs` (part of the checks too) fails when the
`CHANGELOG.md` of either app has no section `## <version>` for the version in its `config.yaml`: the
release job reads it only after the images are built.

The Preview's images are built and published like the normal ones (see Releases above), into
`ghcr.io/shadowtsw/homeace-studio-preview-<arch>:<version>`. A Preview version gets the tag `v<version>` at
the built commit, but on purpose no GitHub release (a release notifies everyone who watches the repository).
Make the two new packages public once, like the normal ones.

The app knows it is the Preview from its version (`0.15.0-preview.2`, `utils/releaseChannel.ts`): it then
shows a "Preview" mark in the top bar and "Give feedback" under About HomeAce, which opens the issue form
`.github/ISSUE_TEMPLATE/preview-feedback.yml` (label `preview`) with the version filled in. The repository
needs the label `preview` once.

The "Preview" mark is a button (`components/layout/PreviewNote.vue`): it opens a note on what the Preview is,
what carries over to the normal app (changes in HA do; favorites, notes, folder colors and the version
history stay per app, since each app has its own config folder) and how to give feedback. It never opens by itself; a dot shows until the
note was opened once on this device (`homeace.previewNoteRead`). When the text changes, raise `NOTE_EDITION`
there, so the dot shows again (last raised to "0.18", the version history).

The rules the maintainer works by:

1. Only finished releases go into the Preview, with the same quality as a normal release.
2. Before every release: a test build on a real HA, the full checks and two approvals. The test build runs as a
   local app (see below), which is for development and testing only; it never replaces a release step.
3. While a line is in the Preview: fixes only; no new features, no logic or breaking changes.
4. Every fix goes through the Preview first, a fix of the normal app too, and the normal app gets it only after
   the Preview's update went well on a real HA. While both apps run the same line, that is the very commit
   (`0.15.7-preview.1`, then `0.15.7`). While the Preview is a line ahead, it gets the fix with its next
   version (`0.16.0-preview.3`), and the normal app gets it as a patch (`0.15.8`) from its own branch.
5. When a line moves on, the very code that last ran in the Preview becomes the normal version (`0.16.0`);
   the normal changelog does not list the Preview fixes one by one.
6. It moves on when the announcement is ready and nothing serious is open; there is no fixed waiting time.
7. Moving on needs its own approval; announcements come only after that.
8. Only in an emergency (a security hole or a risk of data loss in the normal app) may a fix reach the normal
   app without the Preview step, after a second, independent check of the emergency. The test build, the
   checks and the two approvals stay.
9. A serious problem gets a quick `preview.N+1`, or the Preview goes back to the normal app's state; so the
   Preview never changes its own stored data in a way that going back would break.
10. After moving on, both apps run the same line until the next line comes into the Preview
    (`0.17.0-preview.1`).

### Demo app

`homeace-studio-demo/` is a third app, **HomeAce Studio Demo** (slug `homeace_studio_demo`): the same
Stable image, never the Preview's, started with `HOMEACE_DEMO` and `HOMEACE_INGRESS_ONLY` in its
`environment`, plus `NODE_OPTIONS: "--max-old-space-size=256"`: should a script fill the invented home
anyway, the demo stops, not the HA computer. Every demo's start log names Node's heap limit and
whether a Supervisor token is set (`demo/demo-start-log.ts`, never the token): about 300 MB in the demo
app, thousands without the limit. It shows the invented home inside HA and has **no rights in
HA**: `homeassistant_api` and `hassio_api` are false, it has no `ports` and no `map`. HA enforces that,
and anyone can check it on the app's page. Decision: [decisions.md](decisions.md) "Demo app without HA
rights".

The guard `scripts/check-demo-config.mjs` (CI job "Demo config") fails on any key, `environment` line or
file in the folder beyond its allow lists, and on a version below `MIN_DEMO_VERSION` (0.16.2, the first
image with the demo app's guard): HA would pull exactly the image the version names. The folder came with
the Stable release commit of 0.16.2; a Preview before it carried the code only.

What the demo app does differently (`DEMO_ADDON` in the backend, `surroundings.place` = `demoApp`
from `GET /api/preferences`, `isDemoAddon` in `surroundingsStore`):

- Only HA's ingress gets in (`ha/request-guard.ts`), as in the real app; the invented home has upper limits
  (see Demo mode above).
- A "DEMO" mark in the top bar (`components/layout/DemoNote.vue`, built like the Preview's mark): it opens a
  note on the invented home, that nothing reaches HA, that all HA users share it and a restart resets it, and
  "Echte App ansehen". It never opens by itself; a dot shows until the note was opened once on this device
  (`homeace.demoNoteRead`, raise `NOTE_EDITION` with new wording). "Echte App ansehen" opens HA's page of the
  real app: the demo app's own panel address `/<repository ID>_homeace_studio_demo` carries the repository's
  ID, which both apps share (`realAddonPage` in `utils/haPage.ts`), and it opens like "In HA bearbeiten"
  (`composables/useHaPageLink.ts`).
- Left out, as it has no part in trying the app out: the AI access (the MCP endpoint is not started,
  switching it on answers `403 DEMO_UNAVAILABLE`, the settings say "In der Demo nicht verfügbar"), "In HA
  bearbeiten" (HA's editor would open nothing, or a real entry of the same name), and the HA user under
  About HomeAce, which names the demo home instead.
- Stays as in the real app: HA's theme and icon packs (read in the browser only, so the demo looks like the
  user's HA), and "In HA speichern" (it saves into the invented home).

The local demo (`HOMEACE_DEMO` alone, Demo :8099, screenshots) is none of this: no mark, AI access on.

## As an add-on (local app on HA OS, for development)

Since HA 2026.2 the UI calls add-ons **apps** (Settings → Apps). The "Marketplace" (2026.11) is the former
HACS for integrations and cards and is not involved here.

The Supervisor builds the image on HA, from the add-on folder only. That folder therefore needs the sources
next to `config.yaml` and the `Dockerfile`; `scripts/build-addon.mjs` assembles it and removes the
`image:` line, so HA builds the local app from source instead of downloading the released image.
A local app and the installed one can exist side by side; they have separate config folders.
A local app is only ever updated to a newer version, since an older one may not understand what a newer one
stored. While the Preview is a line ahead, fixes of the normal app's line are therefore tried in a second
local app with its own slug and config folder.

1. On HA, install the **Samba share** app (or **Advanced SSH & Web Terminal**) so `/addons` is reachable.
   Settings → Apps → App store (direct: `/config/apps/available`); Samba needs a username and password.
   Samba hides names in its `veto_files` list (by default `icon?` for Mac icon files, which also
   matches a folder called `icons`). So no file or folder in the app may be named like that;
   `build-addon.mjs` stops and names it.
2. Assemble the folder, straight onto the share or locally to copy it yourself:

   ```bash
   node scripts/build-addon.mjs --to \\homeassistant.local\addons  # → /addons/homeace_studio
   node scripts/build-addon.mjs                                       # → dist-addon/homeace_studio
   ```

3. In HA: Settings → Apps → App store → ⋮ → **Check for updates**, reload the page. "HomeAce Studio"
   shows up under **Local apps**. Install it (the first build takes a few minutes: `npm ci`, lint, tests and both builds
   run on HA), start it and turn on **Show in sidebar**.
4. After code changes: run step 2 again and raise `version` in `homeace-studio/config.yaml`.
   - The Supervisor keeps its own copy of local apps; "Check for updates" does not always notice a new
     version (seen on HA 2026.11.2: the update dialog kept showing the old version, "Update" greyed out).
   - Reliable: in the **Terminal & SSH** app run `ha store reload`, then **Update** on the app page.
   - Without a terminal: **Uninstall** the app (keep its data, so `overlay.json` stays), Check for updates,
     reload the page, **Install** again.
   - **Rebuild** only works without a version change; with a new version the Supervisor asks for an update.

Inside the container: `PORT=8099` (ingress port), `STATIC_DIR=/app/public` (built frontend),
`OVERLAY_FILE=/config/overlay.json` (`addon_config` mapping, part of HA backups). HA access comes from
`SUPERVISOR_TOKEN` (`homeassistant_api: true`); no `.env` is needed. With that token set, port 8099 only
answers HA's ingress (172.30.32.2) and refuses everybody else with `403`; a refused address is named once
in the app's log.

To try the production setup without Docker: build both parts, then

```bash
cd backend
PORT=8099 STATIC_DIR=../frontend/dist node dist/main   # UI on http://localhost:8099, API under /api
```
