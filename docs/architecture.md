# Architecture

The overview: parts, layers, module map and HA APIs. Details live on the column pages in [ui/](ui/) and
the feature pages in [features/](features/). The table at the end says which page to read.

## Parts

```text
Browser (HA ingress) ──► backend (NestJS) ──► Home Assistant (REST + WebSocket)
                              │
                              ├──► /config/overlay.json   own extras, no DB
                              └──◄ MCP clients (own port 8098, token)   see features/ai-mcp.md
```

**Shared core** (`core/`): plain TypeScript both sides need: the theme model and the check of an
imported theme, the dry run, blueprints and recipes, template helper settings (`sensors/`), a block's
description (`flow/`), the kinds of "Schalter als …" (`helpers/`) and the schedule helper's week
(`schedules/`); the folders are listed in [core/README.md](../core/README.md). Each side builds a copy
in its own `src/core/`; see [recipes.md](recipes.md#shared-code-in-core).

The HA token stays in the backend. As an add-on it is `SUPERVISOR_TOKEN` with `http://supervisor/core/api`
and `ws://supervisor/core/websocket`. Locally it is `HA_URL` + `HA_TOKEN` from `.env`. With
`HOMEACE_DEMO=true` an invented home in memory replaces HA (`backend/src/demo/`, see [setup.md](setup.md)).

## Backend modules

Layers per module: controller → service → repository interface → HA implementation. Pure logic sits in
its own files without Nest and is unit-tested (`*-analysis.ts`, `*.mapper.ts`, `core/entityIdRefs.ts`, …).

```text
backend/src/
  app.module.ts     ConfigModule (reads ../.env locally), global envelope interceptor + exception filter
  common/           response envelope (api/), error filter, validation errors (pipes/)
  messages/         message IDs + de/en/fr/es/ru catalogs, GET /api/messages         features/i18n.md
  auth/             login with HA in HomeAce's own container (HOMEACE_URL): routes, sessions,
                    guard in front of /api; off inside HA and in the demo     features/docker-login.md
                    admin-only/: inside HA it opens for administrators only   see "Administrators only" below
  ha/               the only place that talks to HA: endpoint, WebSocket, REST, raw types;
                    HaModule swaps in demo/ when HOMEACE_DEMO=true
  overlay/          own extras in one JSON file (FileOverlayRepository)              see "Overlay" below
  snapshot/         HomeSnapshotService: everything at once for check-up, dependencies, areas (20 s cache)
  entries/          automations, scripts, scenes, helpers as one list; update, extras, run/on/off
                                                                                     features/entry-actions.md
  categories/       folders = HA categories: assign, rename, empty folders, colors, order, cleanup/
                                                                                     features/folders.md
  editor/           catalog, flows (read, save, create, delete)                      features/flow-editor.md
  scenes/           scene editor, preview, restore                                   features/scenes.md
  helpers/          storage, group and template helpers: create, settings, copy,    features/helpers.md
                    delete; config-flow/ talks to HA's dialogs of config entries;
                    values/ reads and sets the value of six kinds
  hidden-texts/     the one place that keeps the value of password helpers back     features/helpers.md
  areas/            areas CRUD, derived areas per entry                              features/areas.md
  checkup/          findings                                                         features/checkup.md
  battery/          battery devices, silent ones, rules, battery types               features/battery.md
  dependencies/     who uses what                                                    features/dependencies.md
  groups/           which groups an entity is in, also helpers and YAML              features/dependencies.md
  traces/           run history                                                      features/run-history.md
  rename/           entity ID rename with references                                 features/entry-actions.md
  duplicate/        copies of flows and helpers                                      features/entry-actions.md
  entities/         settings of one entity (name, icon, area, device area, labels, …)  api.md
  lookups/          GET /api/areas, /api/labels, /api/entities, /api/devices; home facts
  surroundings/     where HomeAce runs and what is there, one answer for the UI      see "Where HomeAce runs" below
  preferences/      kept preferences per HA user (ha-user.ts reads the ingress headers; the decorator
                    `@HaUserParam()` gives a controller the user)
  live/             HA events → SSE GET /api/events                                  features/live-updates.md
  ai/               MCP server, access, AI folder plans                              features/ai-mcp.md
  entity-sorting/   the tool "Entitäten einsortieren": context, memory, batch moves  features/entity-sorting.md
  versions/         earlier versions of automations, scripts, scenes (Git light)     features/versions.md
  themes/           own themes per HA user, checked again with core/                features/themes.md
  core/             copy of the shared core/ (themes, dry run, blueprints); edit core/ recipes.md
  templates/        "Ergebnis jetzt": render a formula once, read only               features/templates.md
  dryrun/           dry run with HA's read-only help; trace counter-check (tests)    features/dry-run.md
  blueprints/       blueprints: list, read, check/ (YAML reader + gate in a worker), import,
                    flows from a blueprint, own/ (versions, frozen copies)           features/blueprints.md
  demo/             FakeHa, demo home, demo traces, memory overlay                   setup.md
```

**Reading entries** (`GET /api/entries`): `EntriesService.findAll` → `HaEntriesRepository.findAll` loads
in parallel `config/entity_registry/list`, `get_states`, `config_entries/get` (type `helper`) and
`config/category_registry/list` for all four scopes → `mapToEntries` combines them: kind by domain (or
helper config entry), category name from the scope of the kind, display name like HA (user name →
friendly name → integration name), plus state-only entities (`isInRegistry: false`).

**HA connection:** `HaConnectionService` connects lazily on the first `call`. Each command gets an `id`,
and the answer with the same `id` resolves the promise. `success: false` rejects with `HaCommandError`,
and no answer within 15 s rejects with a timeout. "Unknown command" alone is looked at once more
(`ha-starting.ts`, 0.17.3): HA is asked `get_config`, and while its `state` is not `RUNNING` (HA
starts and has not loaded the integration yet) the command fails with `HaUnreachableError` instead
([api.md](api.md)); the one extra question is also asked for a command a started HA really does not
know (`tag/list` without tags, number units on HA 2025.8). An entity without a registry entry (YAML without `id`
or `unique_id`) is only a state and missing while HA starts: the entry list and the entity list read through
`RestartProofStates` (`ha/restart-proof-states.ts`, 0.18), which keeps those known before as `unavailable` until
HA runs. HomeAce started together with HA knows none from before; they appear once HA has loaded them, and until then
the answer says that it may not be whole (`isHaStarting`, [api.md](api.md)). A registered entity is in the registry
from the first moment, but its state comes when its integration has loaded (a slow bridge: 15 s and more), or as
`unavailable` at the end of the start. The entity list is made from the states, so it asks for these too
(`withRegistered`): `unavailable`, with name, device class and unit from before the restart, else the name from the
registry (`ha/registry-name.ts`). The entry list is made from the registry and has them anyway. `subscribe(eventType, handler)` adds a listener. After
a disconnect it reconnects every 5 s while subscriptions exist and sends them again; a command that
reconnects first sends them all before itself (0.17.3), so nothing it causes goes unheard. It uses Node's
built-in `WebSocket` (Node 22+), with no `ws` package. HA works through our messages in order and sends
events and answers over the same connection, so an event that HA sent before an answer is here first
(used by "Ausführen", [api.md](api.md#post-apientriesentityidrun--turn-on--turn-off)).

**Answer limit:** no answer of HA is parsed when it is larger than its request reads: 64 MB
(`HA_ANSWER_MAX_BYTES`), 8 MB for one flow or blueprint (`HA_FLOW_ANSWER_MAX_BYTES`:
`blueprint/substitute`, `validate_config`, `automation/config`, `script/config` and the REST read of a stored
automation or script, given as `maxAnswerBytes` by the repositories). A parsed answer takes several
times its size in memory, and YAML anchors let a small file in HA's config grow into a huge answer
(lab 12a: one blueprint took the app to 732 MiB). On the WebSocket the length is checked before
`JSON.parse`; the id at the head of the message (HA writes it first) names the request, which alone
fails with `HaAnswerTooLargeError`; the connection stays. A too large event of a subscription has
no handler to tell: it is dropped, logged once per id and reported through `onEventDropped`; the top
bar then says "Verbunden" instead of "Live" ([live-updates.md](features/live-updates.md)). REST bodies are read piece by piece
(`readLimited` in `ha-rest.service.ts`) and the reading stops at the limit. The API answers
`502 HA_ANSWER_TOO_LARGE` for one flow, `502 HA_ANSWER_TOO_LARGE_GENERAL` otherwise ([api.md](api.md));
a blueprint is refused as `limit` instead. The warning is logged once, where the answer is found
(`HaConnectionService`, `HaRestService`); `ApiExceptionFilter` adds none.

`@nestjs/config` 12 is ESM-only, and Jest (CommonJS) cannot load it. So only `ha.module.ts` reads the
config, and `HaConnectionService` gets the resolved endpoint injected. Unit tests never import
`@nestjs/config`.

### Import directions (backend)

Who may import whom, the allowed directions only. Binding are the rules in
`backend/.dependency-cruiser.cjs`; `npm run lint:check` checks them ([Import rules](#import-rules)).

```mermaid
flowchart LR
  module["*.module.ts<br/>(wires)"] --> controller["*.controller.ts"]
  module --> impl["ha-/file-/memory-*.repository.ts"]
  controller --> service["*.service.ts"]
  service --> repo["*.repository.ts<br/>(interface)"]
  impl -. implements .-> repo
  service --> model["*.model.ts / *.constants.ts"]
  controller --> model
```

### Overlay

`OVERLAY_FILE` (add-on: `/config/overlay.json`, locally `../data/overlay.json`). Writes go to a temp file
and are renamed into place. `update()` calls run one after another, so two moves at once cannot lose an
id. Fields (`overlay/overlay.model.ts`): `ownedCategoryIds`, `folders`, `favorites`, `notes`,
`folderColors`, `folderOrder`, `cleanupIgnored`, `checkupIgnored`, `mcp`, `aiPlans`, `entitySorting`,
`userPreferences`, `userThemes`, `battery`, `batteryNotify`, `batteryNotifyDeleted`. A new field:
[recipes.md](recipes.md#new-overlay-field-own-data-ha-does-not-know).

## Frontend

```text
frontend/src/
  views/StudioView.vue   the one page; wires Navigation · List · Detail        ui/layout.md
  components/<feature>/  one folder per feature (ai, areas, battery, blueprints, categories, checkup,
                         cleanup, dependencies, entities, entitySorting, entries, flow, helpers (with
                         schedules/), history, iconpicker, labels, scenes, settings, versions)
  components/common/     DialogFrame, ConfirmDialog, SaveFooter, FormSection, FormField, InlineNameInput, SwitchToggle, ToastHost
  components/layout/     AppTopBar, LanguageMenu, WhatsNewMenu, PaneSplitter, DetailFoldButton, the columns
                         StudioNav · StudioList · StudioDetail, StudioDialogs, CreateDialogs
  components/settings/   the settings window and one file per tab
  composables/           useStudioData, usePreference, useLiveUpdates, … and topic folders:
                         actions/ (page actions with toasts), battery/, blueprints/, contextMenu/,
                         dragDrop/, entryList/, flow/, forms/, groups/, helpers/, panels/, scenes/,
                         schedules/, studio/ (the page), switchAs/, templates/, texts/, timeline/,
                         versions/
  stores/                Pinia, one per concern (entries, studio, settings, editor, folders, …)
  services/              API calls, one file per backend area; api.ts has apiFetch / ApiError
  utils/                 pure logic in topic folders (areas/, battery/, blueprints/, categories/,
                         checkup/, entities/, entries/, entitySorting/, flow/, live/, runs/, sceneValues/,
                         schedules/, templates/, themes/, versions/, whatsNew/) plus small shared
                         helpers; tests in a __tests__/ folder next to the code
  types/                 mirrors of backend models (entry.ts, editor.ts) and types that more than one
                         layer needs (quickMenu.ts, recipeCard.ts, schedules.ts, timeline.ts)
  constants/             kinds, filters, actions, layout, helpers, What's new
  i18n/, locales/        vue-i18n, de.ts is the schema                         features/i18n.md
  styles/                tokens.css (theme Standard, light + dark; font sizes, layers, radii), base.css (shared buttons)   features/themes.md
```

- **Behind HA ingress** the app runs under a changing prefix (`/api/hassio_ingress/<token>/`). So Vite
  builds with `base: "./"`, the router uses hash history, and API calls use the relative path `api/...`.
  Locally Vite proxies `/api` to the backend on port 3000 (no rewrite, the backend keeps the prefix).
- No UI library: own components with scoped plain CSS on the tokens. Icons: `@mdi/font`, because HA
  delivers icon names like `mdi:lightbulb` that must render as they are.

### Import directions (frontend)

The layers from top to bottom; an arrow means "may import at run time", and a layer may also reach
further down (a component may call a service). `import type` is allowed across layers. Stores also use
composables (`usePreference`, in many stores): no rule orders composables and stores, so the sketch
shows what is usual, not a rule. Binding are the rules in `frontend/.dependency-cruiser.cjs`.

```mermaid
flowchart TD
  ui["views/ · components/"] --> composables["composables/"]
  composables --> stores["stores/"]
  stores --> services["services/"]
  ui --> base
  composables --> base
  stores --> base
  services --> base["utils/ · constants/ · types/ · core/<br/>(plain TypeScript, no Vue)"]
```

## Import rules

`npm run lint:check` ends on both sides with `node scripts/check-imports.mjs <tsconfig>`: it reads
every import below `src/` with dependency-cruiser and fails on a broken rule. The rules live in
`frontend/.dependency-cruiser.cjs` and `backend/.dependency-cruiser.cjs`. Every rule is an error, and
there is no list of tolerated old breaches.

| Rule | Side | What it keeps |
| --- | --- | --- |
| `no-runtime-circle` | both | No import circle at run time; a circle that closes only through `import type` is fine. One named exception: `FlowBlock.vue` → `FlowBlockBranches.vue` → `FlowBranchList.vue` → `FlowBlock.vue` (a block draws its branches, which hold blocks again) |
| `core-stands-alone` | both | `src/core/` (the copy of `core/`) imports nothing of the app |
| `not-to-unresolvable` | both | Every import leads to a file or a package that exists |
| `not-to-test` | both | App code imports no test code (backend: `*.spec.ts`, `*.stub.ts`; frontend: `__tests__/`, `*.spec.ts`, `*.test.ts`) |
| `not-to-dev-dependency` | both | App code runs without devDependencies. Backend exception: `express`, which comes with `@nestjs/platform-express` |
| `no-unimported` | both | No file that no other file imports (the entry, `*.worker.ts` files, tests, type declarations and the copies of `core/` aside). A file that only a test imports counts as used, and a group of dead files that import each other is not found |
| `repository-implementation-only-wired` | backend | `ha-*`, `file-*` and `memory-*.repository.ts` are named only in `*.module.ts`, in tests and in `src/demo/` |
| `controller-not-to-repository` | backend | A controller talks to its service |
| `not-to-controller` | backend | Nobody imports a controller, also not with `import type`: types live in `*.model.ts` |
| `utils-stay-pure` | frontend | `utils/` at run time without stores, components, views, composables, services, Vue, Pinia, vue-i18n, vue-router and VueUse |
| `services-stay-low` | frontend | `services/` at run time without stores, components, views and composables |
| `logic-not-to-component` | frontend | Stores, composables, services and utils import nothing from `components/` or `views/` at run time, also no `.ts` file that lies there |

Where things go, so the rules hold:

- A type that more than one layer needs lives in `types/` (frontend) or in a `*.model.ts` (backend),
  not in a component or a controller.
- Logic that needs Vue, a store or the API is a composable, also when it is one small function;
  `utils/` stays plain TypeScript.
- A provide/inject key lives in `composables/`, next to the composable that provides it
  (`composables/flow/flowEditing.ts`).

Pitfalls:

- Write a default import and its types as two lines (`import Frame from "./Frame.vue";` and
  `import type { Show } from "…";`). dependency-cruiser reads `import Frame, { type Show } from "…"` as
  a type-only import and would miss the real one; `check-imports.mjs` refuses that form.
- With a TypeScript version dependency-cruiser does not know, it reads no file and reports no breach.
  `check-imports.mjs` fails unless every `.ts` and `.vue` file below `src/` was read. A red
  `lint:check` with "not read" after a TypeScript update means: update dependency-cruiser first.
- `frontend/scripts/check-imports.mjs` and `backend/scripts/check-imports.mjs` are the same file
  twice, because each side builds from its own folder. Change both; `scripts/check-core-copies.mjs`
  fails when they differ.
- A changed rule changes the two sketches in the same change.
- A re-export through another file washes out the layer: the rules see only the file that imports
  directly. Whoever needs a type fetches it from where it lives, not from a file that passes it on.
- Write `import type { A } from "…"`, not `import { type A } from "…"`: with only type names in the
  braces the second form is read as type-only but stays in the built file as `import "…"`;
  `check-imports.mjs` refuses it.

## Add-on

```text
homeace-studio/config.yaml   slug homeace_studio, ingress on 8099, homeassistant_api, map addon_config:rw,
                             option admin_only
homeace-studio/translations/ name and description of the options in HA, one file per language
homeace-studio/Dockerfile    stage 1 frontend (lint, test, build) · stage 2 backend (lint, test, build, prune)
                             · stage 3 node:22-alpine with backend dist + node_modules and frontend dist in /app/public,
                             an empty /config for user 1000 (own container; in HA the Supervisor mounts over it);
                             no RUN there, so the other architecture needs no emulation
scripts/build-addon.mjs      copies homeace-studio/ + frontend/ + backend/ (no node_modules, dist, .env) into one folder
```

`main.ts` serves `STATIC_DIR` with Express static when the variable is set, and the API stays under
`/api`. Behind ingress, HA strips the `/api/hassio_ingress/<token>` prefix, so the backend sees `/` and
`/api/...`.

### Where HomeAce runs

The UI asks one place where it runs, never several signs: `stores/surroundingsStore.ts`, filled once at
start from `surroundings` in `GET /api/preferences` ([api.md](api.md)). The backend works it out from
its start (`backend/src/surroundings/`: who may reach HomeAce, `REQUEST_GUARD`, and `DEMO_ADDON`).

| Place | What it is | What differs in the UI |
| --- | --- | --- |
| `app` | the app inside HA | nothing, this is the normal case |
| `demoApp` | the demo app inside HA | [setup.md](setup.md), "What the demo app does differently" (`isDemoAddon`) |
| `container` | its own container with a login | [docker-login.md](features/docker-login.md#what-is-different-in-the-container), facts in `container` |
| `demo` | the demo outside HA (local demo, screenshots) | nothing |
| `local` | a real HA without a login (development, tests) | the strip "Ohne Anmeldung gestartet" |

- **Nothing known yet behaves like the app** (before the answer, or when it failed): `place` is null.
  A container opened while HA is away asks again by itself
  ([docker-login.md](features/docker-login.md#what-is-different-in-the-container)).
- **Two other questions stay where they are:** whether a login has to be kept alive (`authStore`,
  answered before anything loads), and whether HA's page is around HomeAce right now (`haWindow()`,
  needed for the theme, the icon packs and HA's app on phones).
- A new difference gets a fact in `Surroundings` only once something in the UI needs it.

### Administrators only

HomeAce Studio opens for Home Assistant administrators only. In HomeAce's own container the login
checks it ([features/docker-login.md](features/docker-login.md)); inside HA the guard in
`backend/src/auth/admin-only/` does, right behind `ha/ingress-only.ts` in `main.ts`. The demo app, the
local demo and development have no such guard (`ADMIN_ONLY`, `admin-only.providers.ts`). `panel_admin: true`
in `config.yaml` also keeps the sidebar entry to administrators.

```text
request ─► ingress-only.ts ─► admin-only.ts
             not /api                        → through: the UI's files hold nothing of the home, and
                                               the page needs them to say why it does not open
             ingress-user-id.ts: exactly one X-Remote-User-Id, written the way the Supervisor writes it
               else                          → 403 ADMIN_ONLY
             admin-check.service.ts: HA's config/auth/list, read by admin-ids.ts
               owner or group system-admin, and active  → through
               anybody else                  → 403 ADMIN_ONLY
               HA does not say               → 503 ADMIN_CHECK_WAITING
```

- **One answer for all users**, kept for a minute as the administrators' IDs only; requests that come
  meanwhile wait for the same question. A right given or taken away counts within that minute.
- **HA does not answer** (restart, no answer in time, an answer in another form): an administrator of
  the last answer stays let in for 15 minutes, so a restart of HA does not take the page away from
  somebody at work. Nobody else gets in, and "no administrator" is never said from an old answer. HA is
  asked again after 5 seconds at the earliest (`ADMIN_TIMING`). A request waits at most 5 seconds for
  HA; the question stays open and a late answer still counts.
- **The live stream** checks again when the next question is due and ends when the right is gone
  (`auth/stream-tie.ts`, shared with the container's login).
- **The app's log** names each refused user once, with the first characters of the ID only, and says
  once when HA does not answer and when it does again.
- **The page** (`AdminPage.vue` in the shell `EntryPage.vue`, which the container's login shares) takes
  the studio's place: "HomeAce Studio ist nur für Administratoren von Home Assistant." or "Home
  Assistant antwortet gerade nicht." Its texts are the frontend's own, the backend's catalog would be
  refused. `stores/adminStore.ts` hears every answer (`services/adminWatch.ts`). At the start "waiting"
  asks again every 3 seconds and goes on by itself; the other page stays until it is loaded again.
  While somebody works, "waiting" leaves the studio and its unsaved work alone and the top bar says
  "Wartet auf Home Assistant"; a right taken away brings the page.
- **EventSource does not tell why a stream was refused**, so inside HA the page asks `auth/session`
  itself after the stream ended (404 there means: let in).
- **The way back in** is the switch `admin_only` ("Nur für Administratoren", on by default) in the app's
  configuration in HA, for the case that this check ever keeps an administrator out. The Supervisor
  writes it to `/data/options.json`; HomeAce reads it once at start (`admin-only.option.ts`), so it works
  after a restart of the app also while the page does not open. Only a written `false` turns the guard
  off, and the start log says so; a missing or unreadable file means on.
- The AI access (MCP) has its own port and its own token; this guard does not touch it.

## HA APIs we rely on

Risk per area, quick checks and the check per HA release: [ha-compatibility.md](ha-compatibility.md).

| Purpose | API |
| --- | --- |
| Categories (per scope: automation, script, scene, helpers) | WS `config/category_registry/list · create · update · delete` |
| Entity properties: name, icon, area, labels, category, aliases, hidden, disabled, entity ID | WS `config/entity_registry/list · get · get_entries · update` |
| Who is an administrator (see "Administrators only" above) | WS `config/auth/list` |
| Labels, areas | WS `config/label_registry/*`, `config/area_registry/*` |
| Floors (names for flow targets) | WS `config/floor_registry/list` |
| Tags (names for triggers) | WS `tag/list` |
| Devices (name and area, for the entity picker and derived areas; child devices through `parent_device_id`) | WS `config/device_registry/list` |
| Automation / script config as HA runs it | WS `automation/config`, `script/config` |
| Automation config (stored, write, delete) | REST `GET/POST/DELETE /api/config/automation/config/<id>` |
| Script config | REST `/api/config/script/config/<object_id>` |
| Scene config | REST `/api/config/scene/config/<id>`; preview with service `scene.apply` |
| Helpers (input_*, counter, timer) | WS `<domain>/list · create · update · delete` |
| Config-entry helpers (template, group, …) | WS `config_entries/get` (listed only) |
| Integration names for the tool "Entitäten einsortieren" ("hue" → "Philips Hue") | WS `manifest/list` (optional: without it the domains are used) |
| Block catalog of the visual editor | WS `trigger_platforms/subscribe`, `condition_platforms/subscribe`, `get_services`, `frontend/get_translations` |
| Device blocks: HA's words per integration, names of their devices and entities (registry ID → entity ID) | WS `frontend/get_translations` (category `device_automation`, `integration`), `config/device_registry/list`, `config/entity_registry/list` |
| Attributes of a few entities, for choosing one in the flow editor | WS `subscribe_entities` (its first event only) |
| Run, on / off, `scene.apply` | WS `call_service` |
| Value of a helper: read, set, count, timer | WS `subscribe_entities` (its first event only), `call_service` (a fixed table of services) |
| Run history | WS `trace/list`, `trace/get` |
| "Ergebnis jetzt" of a formula (read only, HA's time limit, one per person) | WS `render_template` (first event, then unsubscribed) |
| Dry run: HA answers what the engine cannot (read only) | WS `test_condition`, `render_template` |
| Dry run: trace counter-check (test builds only) | WS `trace/list`, `trace/get`, `history/history_during_period`, `get_config` |
| Live changes | WS `subscribe_events` (`state_changed`, `*_registry_updated`) |
| Dependencies | computed from the flow configs and the members of scenes and groups (no extra API; `search/related` knows no roles and would need one call per entry, so it is only asked about one entity when a group shows no members right now) |
| Blueprints: list, read (with markers), save, delete, who uses one (admins only) | WS `blueprint/list · substitute · save · delete`, `search/related` (`automation_blueprint`, `script_blueprint`), `validate_config` (whether HA would load a flow, 0.17.2); `blueprint/import` is not used (the browser fetches, HomeAce checks) |

## Which page to read

| Task touches … | Read |
| --- | --- |
| page layout, splitters, responsive, top bar, What's new | [ui/layout.md](ui/layout.md) |
| tree, special nodes, area view, drag and drop | [ui/navigation.md](ui/navigation.md) |
| list, filter, search, groups, ticking, "Neu" | [ui/list.md](ui/list.md) |
| detail header, tabs, properties, save footer | [ui/detail.md](ui/detail.md) |
| automations / scripts editor | [features/flow-editor.md](features/flow-editor.md) |
| scenes | [features/scenes.md](features/scenes.md) |
| helpers | [features/helpers.md](features/helpers.md) |
| schedule helper, the week editor, the time line with anchors | [features/schedules.md](features/schedules.md) |
| folders, HA categories, tidy-up assistant | [features/folders.md](features/folders.md) |
| labels: assign, manage, uses before delete | [features/labels.md](features/labels.md) |
| icons, icon packs, icon search | [features/icons.md](features/icons.md) |
| areas | [features/areas.md](features/areas.md) |
| check-up | [features/checkup.md](features/checkup.md) |
| dependencies | [features/dependencies.md](features/dependencies.md) |
| run history | [features/run-history.md](features/run-history.md) |
| formulas (templates), the formula window, "Ergebnis jetzt" | [features/templates.md](features/templates.md) |
| dry run ("Probelauf"), trace counter-check | [features/dry-run.md](features/dry-run.md) |
| blueprints, recipes ("Rezept"), ingredients, YAML for HA | [features/blueprints.md](features/blueprints.md) |
| run, rename, entity ID, duplicate, delete, favorites, notes | [features/entry-actions.md](features/entry-actions.md) |
| several entries open at once in the detail column | [features/detail-tabs.md](features/detail-tabs.md) |
| what an entry opened again shows at once, lock and hint until HA has answered | [features/detail-cache.md](features/detail-cache.md) |
| live updates | [features/live-updates.md](features/live-updates.md) |
| AI / MCP | [features/ai-mcp.md](features/ai-mcp.md) |
| login in HomeAce's own container (Docker), sessions | [features/docker-login.md](features/docker-login.md) |
| guide and compose template for people's own container | [docker.md](docker.md) |
| the tool "Entitäten einsortieren" | [features/entity-sorting.md](features/entity-sorting.md) |
| themes, brightness, colour tokens | [features/themes.md](features/themes.md) |
| texts, languages, error messages | [features/i18n.md](features/i18n.md) |
| new endpoint, HA command, overlay field, component | [recipes.md](recipes.md) |
| a new HA release, what it can break, HA interfaces at risk | [ha-compatibility.md](ha-compatibility.md) |
