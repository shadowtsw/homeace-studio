# Tutorial site

The public tutorial on GitHub Pages: `https://shadowtsw.github.io/homeace-studio/`. It lives on short
clips and a few sentences per task, in English. Built with VitePress from `site/`; it is not part of
the app and not part of the add-on image.

## Where what lives

| What | Where |
| --- | --- |
| Pages (Markdown) | `site/index.md`, `site/get-started/`, later `site/guides/` |
| Settings, menu, search, footer with the version | `site/.vitepress/config.ts` |
| HomeAce colours on VitePress's theme | `site/.vitepress/theme/homeace.css` (values of the theme Standard in `frontend/src/styles/tokens.css`) |
| `<Clip name="…" label="…">` | `site/.vitepress/theme/Clip.vue` |
| *Good to know*, read from the app's texts | `site/good-to-know.data.ts` + `site/good-to-know.md` |
| Content Security Policy in every page | `site/scripts/csp.mjs`, runs after `vitepress build` |
| The clips | not in git: `site/public/clips/<name>.mp4` + `<name>.jpg`, recorded by `scripts/recordings.mjs` when the site is published |

## Rules

- **Only what is in Stable.** Beta features stay out until the owner approves them (that is why
  *Good to know* leaves out `sortingEntities`, see `LEFT_OUT` in `good-to-know.data.ts`). Phones are not
  advertised; texts name results, never how something is built.
- **English only**; button names exactly as in `frontend/src/locales/en.ts`, in italics (*Save to HA*).
  More languages only when users ask; a language is one entry in `locales` of the config and a folder.
- **Every guide page:** the title is a task, then a clip, one to three sentences, at most one
  *Good to know* box, links to related pages. Where a task can be done by dragging, dragging is shown
  first: drag and drop is the main feature of the site.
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

## Pitfalls

- A script that starts `vitepress preview` as a child process must not leave its output in a pipe
  nobody reads (`stdio: "ignore"`): the full pipe stopped the server, and the script hung before its
  browser started (11.12.2026).
- `en.ts` is imported by the data loader; it may only import types (`import type`), otherwise the site
  build would need the app's aliases.

## Not built yet

The Pages workflow (release + button, recording in GitHub Actions), the clip and italics checks in
`checks.yml`, the clip step in `pruefen.mjs --stufe alles`, the new clip scripts in `recordings.mjs`
(Linux/Chrome, MP4 + still picture), the guide pages. Plan and decisions: handover
`Übergaben/tutorial-seite.md` in homeace-internals.
