# core

Plain TypeScript that the frontend and the backend both need, without any dependency and without
Home Assistant:

- `themes/`: the theme model and the check of an imported theme (the browser checks it in its gate,
  the backend checks it again before it stores it).
- `dryrun/`: the dry run ("Probelauf", 0.15): what one run of an automation or script would do,
  worked out from its config and the states, without running anything. Entry point
  `runDryRun.ts`, types in `dryrunFormat.ts`.

- `blueprints/`: blueprints and recipes (0.17): the gate for a blueprint from outside, the reader,
  the recipe (blueprint ↔ recipe ↔ automation), the form model, presets for a room, formulas and
  "Je nachdem", the YAML writer. See `docs/features/blueprints.md`.

- `sensors/`: what HA allows for a sensor by device class (units, state classes), copied from HA,
  and the one check of a template helper's settings (`templateCheck.ts`) that the form and the backend
  both run, with the kinds HomeAce changes and the longest template it sends.

- `flow/`: a block's description (HA's `alias`, 0.17.0 Fund 17): its limit and the check the backend
  runs again before a flow or an own blueprint is saved (`descriptions.ts`); the lists of a wait
  (`waitBranches.ts`).

- `entityId.ts`: what an entity ID looks like (one rule for the app and the backend), the rule for a service
  name, and the entities every home has (`sun.sun`, `zone.home`).

- `entityIdRefs.ts`: where an entity ID stands in a config and the config with a new one ("Entity-ID ändern"
  with "Verweise"): the backend rewrites HA's saved flows with it, the frontend unsaved edits (0.17.3).

- `entries/`: how many rows "Alle angleichen" sends per request (`alignNames.ts`): the backend refuses
  more, the page sends in parts of that size; the one rule for a name or folder path HomeAce writes into
  HA (`plainName.ts`, 0.18.0): no control character, no half character pair. The backend refuses others
  (`@IsPlainName`), the folder and area dialogs say it before the click; `plainNameOf` turns a name HA
  has into one that passes (a space for each run of control characters), for names HomeAce suggests.

- `helpers/`: the kinds of "Schalter als …" and which of them can be inverted (`switchAs.ts`);
  the value of a helper (`helperValue.ts`: kinds, commands, reading HA's state) and the one check of a new
  one (`helperValueCheck.ts`).

- `scenes/`: the most devices HomeAce Studio saves in one scene (`limits.ts`): the backend refuses more,
  the editor says it before the click (0.18.0).

- `labels/`: the most labels HomeAce Studio gives one entry or entity (`limits.ts`, 0.18.0): an entry
  with more from HA may lose labels but never grow; the backend refuses, the label picker says it
  before the click.

- `attributes/`: which attributes open a camera, a picture or an account (`secretAttributes.ts`, 0.18.0): the
  backend leaves them out of the attributes it offers, the scene editor shows "verdeckt" for them.

- `schedules/`: the schedule helper (0.17): HA's week format, times, the editor's blocks in seconds of the
  week (over midnight, joined and split like HA stores them) and the check of a week HA would refuse.

- **Edit only here.** `node scripts/sync-core.mjs` copies everything into `frontend/src/core/` and
  `backend/src/core/`; each side builds its copy like its own code. The checks fail while a copy
  differs (`scripts/check-core-copies.mjs`).
- Relative imports only, no `@/…`, nothing from Vue, NestJS or the DOM. No user-facing texts: return
  codes, the frontend says them in the user's language.
- Tests sit in `__tests__/` folders and use Vitest; they are copied to the frontend only and run with
  its tests.
- Why copies and not a package: the Dockerfile, `build-addon.mjs` and the image workflow stay as they
  are (owner's decision 2026-11-27). A real package is possible later without changing the code here.
