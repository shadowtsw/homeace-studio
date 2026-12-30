# Dry run ("Probelauf")

Works out what one run of an automation or script would do, from its config and the states of the
home, without running anything: which trigger starts it, which conditions pass, which branches are
taken, which calls would go out. Where it cannot work something out, it asks; the answers are the
later "Regler" (sliders) of a dry-run view.

**Status (0.15):** internal only, no UI and no endpoint. A UI comes after the counter-check's numbers,
after 0.15 at the earliest, and first as a beta (owner's decision 2026-11-27).

**First user in the UI (0.17 D1):** "Ausprobieren" in the dialog "Je nachdem" runs the rows as a
`choose` through the engine with demo states and a demo clock, in the browser, without HA
(`tryOutConditional` in `core/blueprints/form/conditional.ts`, `tryOutRow` in
`frontend/src/utils/blueprints/conditionalValues.ts`; see [blueprints.md](blueprints.md)).

## Where what lives

| What | File |
| --- | --- |
| Engine: input/output types, statuses, reasons, questions, limits | `core/dryrun/dryrunFormat.ts` |
| Entry point `runDryRun`, and `runDryRunAsking` (asks open questions elsewhere, runs again) | `core/dryrun/runDryRun.ts` |
| Conditions (state, numeric_state, time, trigger, and/or/not; asks the rest) | `core/dryrun/conditions.ts` |
| Actions (if, choose, repeat, parallel, sequence, wait, stop, variables, calls) | `core/dryrun/actions.ts` |
| How a wait ends, and which of its lists runs (`on_complete` / `on_timeout`, HA 2027.1) | `core/dryrun/wait.ts` |
| Recording, merging, marking skipped / not reached branches, step and depth limits | `core/dryrun/trace.ts` |
| Reading values from a config (durations, times of day, numbers, entity ids, cleaned params) | `core/dryrun/values.ts` |
| HA's `trigger` variable as far as the config and states tell it | `core/dryrun/triggerVariables.ts` |
| HA answers what the engine cannot (read only): `test_condition`, `render_template` | `backend/src/dryrun/dryrun.service.ts`, `ha-questions.ts` |
| Trace counter-check: replay a real run, compare with HA | `backend/src/dryrun/trace-replay.ts` (pure), `dryrun-check.service.ts` |
| Counter-check in test builds: runs on its own, writes the report | `backend/src/dryrun/dryrun-check.runner.ts`, switch `dryrun-check.switch.ts` |
| Module (no controller) | `backend/src/dryrun/dryrun.module.ts` |

`core/` is copied to the frontend and the backend (see [recipes.md](../recipes.md#shared-code-in-core)).

## Input and output

- **Input:** the stored config (new and old key style; scripts with `sequence`), the states (state,
  attributes, time of the last change), which trigger fires (its place in the list, optionally the
  changed entity) or a run by hand, "now" in the home's time zone, and answers by question id.
- **Output:** a result per block, by the same path the flow view uses (`actions.2.then.0`); the calls in
  the order they would happen (service, scene, event, device action with entities and data, never
  run); every question; and how the run ends (`done`, `conditionsFailed`, `stoppedByCondition`,
  `stopped`, `stoppedWithError`, `timedOut`, `waitsForever`, `limit`, `blueprint`, …).
- **Status per block:** `ran`, `skipped` (branch not taken, switched off, conditions of a run by hand),
  `notReached` (after the end), `assumed` (asked, taken as "passes" meanwhile), `open` (a wait, taken as
  "comes"), `unknown` (a kind the engine does not know; the run goes on). Conditions also carry
  `passed` and a reason code with values; the frontend says them in the user's language.

## What it works out, what it asks

| Works out itself | Asks (and assumes meanwhile) |
| --- | --- |
| state (lists, `match: any`, attributes, an `input_*` entity as wanted state, `for` from the last change) | template conditions and the template shorthand |
| numeric_state (limits from entities too) | sun, zone, device, unknown condition kinds |
| time (over midnight, weekdays, `input_datetime`) | `value_template`, a templated state or `for` |
| trigger id (a trigger without id has its place as id, as in HA) | repeat count / `for_each` from a template; `while` / `until` that do not end at once |
| and / or / not, if / then / else, choose, sequence, parallel, stop, variables, delay (skipped) | wait_template / wait_for_trigger: "comes" or "time runs out" |

## HA's rules it follows

- Errors (unknown entity, no number) count like HA: the automation's own conditions check all and fail
  at the end; `if` / `choose` stop at the first error and take the other branch; a group decides by
  the conditions that pass or fail first.
- A `repeat` with `while: []` counts as met in HA, so it repeats until HA stops it after 10,000
  rounds; the engine still asks for the rounds, but gives the step the reason code
  `repeatWhileEmpty` (not `repeatTimes`), so a view can say so. `until: []` runs once, as before.
- A switched-off condition neither passes nor fails a group; switched-off actions are skipped.
- A failed condition **action** ends only its own sequence (then, else, an option, a round, a branch of
  parallel); at the top it ends the run. `stop`, a wait without a timeout that never comes and
  `continue_on_timeout: false` end the whole run, also from inside parallel (after all branches).
- A run by hand (HA's "Run actions") has no trigger: `trigger.id` is undefined and the conditions are
  skipped, unless the run checks them on purpose.

## Limits (outside input)

The config comes from outside, so its size never decides the work: at most 2000 steps, 30 levels deep,
10 traced rounds per repeat (at most 1000 counted), 200 entities per block. Values in reasons are
plain, short text without tags or invisible characters. Entities and answers are read only from the
object's own keys, never from its prototype. The input is never changed.

## HA's help (read only)

`DryRunService.run()` hands the open questions to HA, at most 25 per round, one after the other, for 3
rounds at most (new branches can ask new questions). Conditions go to WS `test_condition`; repeat
templates to `render_template` (strict). Both get `trigger` (`triggerVariables`) and the automation's
own `variables` (templates rendered by HA, names starting with `__` skipped). Waits and `while` /
`until` stay open. An error from HA leaves the engine's assumption. Answers given in the input always
win and are never asked. HA always uses the real states: right for "now", not for a slider value.

## Trace counter-check (test builds only)

Replays the runs HA kept and compares the engine's way with HA's, to measure how often the engine is
right before any UI shows it.

1. **Switch:** `DRYRUN_CHECK` is `false` in the repo; `dryrun-check.switch.spec.ts` fails otherwise, and
   the release workflow builds from the repo. Only `node scripts/build-addon.mjs --dryrun-check` sets it
   to `true`, in the copied sources of that build (and drops the guard test there). With `false`, the
   check's providers are not set up at all.
2. **No endpoint:** with the switch on, `DryRunCheckRunner` runs the check 2 min after the start and then
   once a day (never in demo mode, never twice at once) and writes the report to
   `<config folder>/dryrun-check/latest.json` (plus the newest 30). In HA that folder is reachable
   through the `addon_configs` share.
3. **Replay:** each run with the config it used (from the trace), its trigger and changed entity, "now"
   = the run's start in HA's time zone, the states at that moment from WS
   `history/history_during_period` (the trigger entity from the trace itself). What the engine asks is
   answered from the trace (condition results, rounds of a repeat, whether a wait ended by itself).
4. **Compare** by block path (HA's `action/1/if/condition/0` → `actions.1.if.0`; a single action inside
   parallel is `parallel/0/sequence/0` in HA): reached or not, the condition's result, the number of
   runs, then the run's end and the calls (counted by name).
5. **Counted:** only blocks the engine worked out itself (not assumed, not answered from the trace).
   Not compared: runs still going, cancelled or never started; blocks without a state in the history
   ("nicht prüfbar"); runs where HA itself recorded an error ("Fehler in HA", e.g. a template that gave
   no list): the engine runs nothing, so it cannot know.
6. **Numbers:** block hit rate and run hit rate. The script `Werkzeuge/probelauf/gegenpruefung.mjs` in the
   private repo writes them to its statistics, one line per test build and HA check.

## Tests

- `core/dryrun/__tests__/`: the demo's automations, the battery notification, every branch kind, HA's
  error rules, limits, outside input, the asking loop.
- `backend/src/dryrun/*.spec.ts`: HA's answers with a fake connection; the replay against real traces of
  a throwaway HA 2026.12.0b2 (`__fixtures__/ha-traces.json`); the runner; the switch.

## Adding a block kind

1. Condition: a branch in `checkInside` (`conditions.ts`) that records `ran` with `passed` and a reason;
   if it cannot be worked out, `askCondition`. Action: `branchAction` (with inner lists) or
   `simpleAction` (`actions.ts`); inner lists also in `actionChildren` (`trace.ts`), so skipped branches
   get marked.
2. A new reason or outcome goes to `dryrunFormat.ts` (codes only, no texts).
3. A test in `core/dryrun/__tests__/`; if HA's trace paths differ, a case in `trace-replay.spec.ts`
   (best from a real trace).
