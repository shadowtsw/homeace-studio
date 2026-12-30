# Run history

The "Verlauf" tab of automations and scripts: HA's traces as runs by day. The selected run is shown block
by block, and "Im Ablauf zeigen" puts it on the flow.

## Where what lives

| What | File |
| --- | --- |
| `GET /api/traces/:entityId`, `PUT /api/traces/:entityId/stored` (keep more runs) | `backend/src/traces/traces.controller.ts`, `traces.service.ts` |
| HA trace → `Run` (result word, what started it, steps in time order) | `backend/src/traces/trace-mapper.ts` (pure) |
| Whether a run ran today's flow (`configAtRun`): the part of a config that decides the blocks, compared | `backend/src/traces/run-config.ts` (`flowPartOf`, `configAtRunOf`, pure) |
| Tab: runs by day, selected run step by step, "Die letzten 20 merken" | `frontend/src/components/history/RunHistoryView.vue`, `RunHistoryItem.vue` (one run in the list), `RunResultDot.vue` (result icon), `RunStepRow.vue`; loading, selection, day groups and "merken" in `frontend/src/composables/useRunHistory.ts`, result icons and colors in `constants/traces.ts` |
| Bar above the flow while a run is shown on it | `frontend/src/components/history/RunOverlayBar.vue` |
| Run → state per display block (`fired`, `passed`, `failed`, `notReached`, …) | `frontend/src/utils/runs/runStates.ts` (`tracePathOf`, `runStatesFor`) |
| A run on the blueprint's flow, for an entry made from a blueprint (0.17.3, Fund 55): which blocks are surely the steps HA ran, and whether HA runs what the page shows | `frontend/src/utils/runs/blueprintRunStates.ts` (`blueprintRunStatesFor`, `ranAsBlueprint`), wired in `frontend/src/composables/flow/useBlueprintRun.ts` |
| Durations and times | `frontend/src/utils/runs/runTime.ts` |
| Store: runs of the open entry, `shownRunId`, `showings` (counts each "Im Ablauf zeigen"), `showAgain` (an [open tab](detail-tabs.md) comes back with its run), `fitOf` (may a run go onto the blocks shown now) | `frontend/src/stores/tracesStore.ts`, `services/tracesService.ts`; the rule in `utils/runs/runFit.ts` (pure) |
| Texts per run state, and per run (start, duration, list line, day, when); a state stands beside its word when "war" and "verlangt" read the same (0.17.0, Fund 43) | `frontend/src/composables/texts/useRunTexts.ts` |

## Flow

1. `RunHistoryView` (through `useRunHistory`) loads on mount and on entity change (`tracesStore.load`). The store drops answers for
   an entry that is no longer open. After live changes, `refresh()` reloads quietly, because a running
   run may be done now. A run starting or ending changes no state in HA, only attributes: the live
   message `run` (see [live-updates.md](live-updates.md)) calls `refreshRuns(entityId)`, which reloads
   quietly when exactly this entry's runs are loaded. A picked run stays picked, a running one turns
   "Durchgelaufen", a new one appears on top (and is shown while none is picked, as always); a run
   "Im Ablauf zeigen" follows on the flow. Answers come in order: an older one never replaces a newer.
   Once another entry is shown, the runs are let go (`tracesStore.leave`): no minute, message or retry
   asks for them. Coming back, `load` shows what was remembered ([detail-cache.md](detail-cache.md)) and asks.
2. The backend reads `trace/list` (summaries), then `trace/get` for the runs it shows. If HA dropped a run
   meanwhile, the summary has to do. `trace/list` needs a `domain`; HA refuses it without one, so
   the check-up (`HomeSnapshotService`) asks once for automations and once for scripts.
3. "Im Ablauf zeigen" → `traces.showOnFlow(runId)` and the tab switches to the flow. For a run of today's
   flow (`configAtRun`, see [below](#a-run-of-an-older-flow-0173)) `EntryFlowTab` computes
   `runStatesFor(run, displayFlow)` and passes it to `FlowView`, which provides it (`FLOW_RUN_STATES`) to
   every `FlowBlock`. Opening another entry resets it. The folded blocks it reached open (`useRunFolds`)
   and stay open after "Ausblenden", which only takes the marks away (0.17.1, Fund 46); what the user
   folds meanwhile stays folded while the run goes on, see
   [flow-editor.md](flow-editor.md#folding-and-descriptions-0170-funde-16-and-17). An entry made from a
   blueprint shows the blueprint's flow instead: see
   [A run on a blueprint's flow](#a-run-on-a-blueprints-flow-0173-fund-55).
4. Block ids (`actions.2.then.0`) map to HA's trace paths (`action/2/then/0`) with `tracePathOf`.
5. The triggers of a "Warten bis" (`wait_for_trigger`) have no steps of their own: HA files the trigger it
   waited for on the wait step, `{ wait: { remaining, completed, trigger: { idx: "1", id, … } } }`, and
   `trigger: null` while it waits, after the time ran out (with `continue_on_timeout: false` the step also
   has `timeout: true` and the error `TimeoutError`) and when the run was stopped. `idx` counts like the
   triggers of an automation (those in a list one after the other, `flatTriggers`), an own `id` does not
   matter. `runStatesFor` marks that trigger "fired", the others "notFired", all "running" while the run
   waits there; a list fired when one of its triggers did (0.17.0, lab HA 2025.8.0 and 2026.12.2, same
   shape in both). Before, every one of them was "Nicht erreicht".
   HA names no `choice` for the wait's lists `on_complete` / `on_timeout` (2027.1), so `waitBranchOf`
   (`utils/runs/waitSteps.ts`) takes it from `completed`: the other list is "not taken", the wait step
   says "Eingetreten" / "Zeit abgelaufen". While the run waits or was stopped there, both are "not reached".
   `NESTED` in `backend/src/traces/run-config.ts` has to know every such list: otherwise a renamed step in
   it makes a run count as "older".

## A run on a blueprint's flow (0.17.3, Fund 55)

An automation or script made from a blueprint shows the blueprint's flow with its places
(`BlueprintValuesView` → `RecipeView` → `FlowView`), HA ran the filled-in one. Before, "Im Ablauf
zeigen" marked nothing there. **The rule: better no mark than a wrong one, and where blocks stay
without a mark the bar above the flow says so.**

- **Why the blocks can be matched:** filling in puts a value where a place (`!input`) stands and moves
  nothing that is fixed. A fixed block therefore has the same config path, and so the same id, in the
  blueprint's flow (`recipeDisplayFlow`, ids are paths in `recipe.flow`) and in the filled-in flow
  (`displayFlow` from HA's `automation/config` / `script/config`). `blueprintRunStatesFor` reads the run
  on the **filled-in** flow with `runStatesFor`, where HA's count holds (triggers in a list count
  through, a condition reads in the words of the entity filled in), and hands each fixed block of the
  blueprint the state of the block with its id.
- **Which blocks take a state** (`isFixedItem`, a walk along the id through `recipe.flow`): those whose
  path leads through no `!input` and ends on none, and that are no place for own steps
  (`block.slot`). So never: a place in any form (`- !input x`, `- sequence: !input x`,
  `then: !input x`, `triggers: !input x`), an ingredient that stands for a whole list or item, and what
  the user put into a place (`SlotLane` shows it and provides no run). **After a plain place in a list
  (`- !input x`) the rest of that list takes none either:** HA takes exactly one item there and
  refuses a list (see the table), the items after it would match, and no mark hangs on that.
- **The guard `ranAsBlueprint`:** before any mark, the config HA hands out must have the blueprint's
  triggers, conditions and actions (a script: `sequence`) item for item, with any value in the places.
  It has not when the automation carries own `triggers` / `conditions` / `actions` beside
  `use_blueprint` (written by hand, HA lets them win), when the page shows another version than HA runs
  ("Wert eintragen …"), or when the file changed and HA has not loaded it again. Then **no block is
  marked** and the bar says `history.overlay.noFit` instead of its usual sentence. HA's two spellings
  compare the same (`trigger` / `triggers`, `condition` / `conditions`, `action` / `actions`,
  `service` / `action`, `platform` / `trigger`), and ids are matched with their section in the newer
  one: for a file in the older spelling HA hands out `triggers`, `conditions`, `actions` and `action:`
  in the steps, but keeps `platform:` in a trigger (measured).
- **Wiring:** `useBlueprintRun` in `EntryFlowTab` takes the recipe the page shows from
  `blueprintFillStore.session` (only while a run is on the flow), builds its flow without names or
  catalog (ids and places only) and provides the states (`FLOW_RUN_STATES`). `provideFlowContext` lets a
  flow view without a run of its own show the one provided around it, so `BlueprintValuesView` and
  `RecipeView` pass nothing along. `useRunFolds` gets the blueprint's flow and these states, so a
  folded block the run went into opens as elsewhere. `RunOverlayBar` gets `gap`: `"places"` adds
  `history.overlay.placesOpen` to the usual sentence, `"all"` replaces it with `history.overlay.noFit`,
  `null` (a blueprint without a place, or no blueprint) changes nothing.
- **A run from before a change** of the values or of the blueprint's version marks nothing (0.17.3):
  see [A run of an older flow](#a-run-of-an-older-flow-0173). The guard above compares with the config
  HA has now; `configAtRun` compares the run with it.

**Measured** (lab, throwaway HA 2026.12.3 and 2025.8.0, the same in both: paths, handed-out config and
what HA refuses; `trace/get` after one run each):

| Blueprint has | Value | HA's paths of the run |
| --- | --- | --- |
| No place: `if`, `choose`, `or`, two triggers | values only | 1:1 with the file: `trigger/1`, `condition/1/conditions/0`, `action/1/then/0`, `action/2/choose/0/conditions/0`, `action/2/default/0` |
| `- sequence: !input x` between two steps | 2 steps / none | `action/1`, `action/1/sequence/0…1`, then `action/2` / `action/0 · action/1 · action/2` |
| `then: !input x` | 2 steps / none | `action/1/then/0…1` / none; the step after the `if` is `action/2` in both |
| `- !input x` between two steps, triggers or conditions, also inside `choose` and `if` | a list (2, 1 or 0 items) | **HA refuses to save** (400, "expected dictionary" / "expected a dictionary") |
| the same | one mapping | one item: `action/0 · action/1 · action/2`, the trigger after it is `trigger/2` |
| `- triggers: !input x` between two triggers | 2 triggers / none | the trigger after it fires as `trigger/3` / `trigger/1`: HA counts through, the config keeps the list |
| `triggers: !input x`, `conditions: !input x` | 2 items | `trigger/0…1`, `condition/0…1` |
| Older spelling (`trigger:`, `platform:`, `action:`, `service:`) | | the same paths; the handed-out config says `triggers` / `conditions` / `actions` and `action:` |

## A run of an older flow (0.17.3)

HA's paths say where a step stood when the run ran. Once the flow changed (edited, a new blueprint
version through "Bisherige ersetzen", another value in a place), the same path can name another block:
version 2 puts "Benachrichtigung" in second place, and yesterday's run would mark it "erledigt"
although it never ran. **The rule: a run is put on today's blocks only when it ran today's flow.**

- **Backend:** `trace/get` hands out the config the run ran (`config`, filled in from its blueprint,
  the same `raw_config` that `automation/config` / `script/config` hand out). `TracesService` takes
  today's config as the flow tab shows it (`orShownOfDisabled`: one disabled in HA filled in like HA
  runs it), `flowPartOf` takes the part of both that decides the blocks, and `configAtRunOf` compares
  them key order aside (`sameConfig`). Each `Run` carries `configAtRun`: `current`, `older` or
  `unknown` (docs/api.md).
- **What is compared:** triggers, conditions and actions (a script: `sequence`) with every value in
  them. A value counts because the block shows it beside the mark (the trigger "Tür geht auf" marked
  "Hat ausgelöst" while the run came from another door). **Left out:** the head (name, description,
  mode, variables, HomeAce's marks) and `trace` ("Die letzten 20 merken" writes it and must not
  make every run old), and the name (`alias`) of a step, a trigger, a condition or an option of a
  "choose": renaming a block moves no step. A name is left out only where it names an item; under
  `data`, `target` and other values it stays a value. HA's two spellings count the same
  (`trigger:`/`triggers:`, `service:`/`action:`, `platform:`/`trigger:`), a missing top-level
  list counts as an empty one, and a single item counts as a list of one (`trigger: {…}` written by hand in
  automations.yaml, also nested in `then`, `if`, `sequence`): HA records the same paths for it, and its own
  editor writes the list on the first save, which moves no step (measured, see below).
- **Unknown:** a run without its config (HA dropped it between `trace/list` and `trace/get`, the
  summary has none) or no config of today (disabled and in no file HomeAce can read; a disabled one
  whose blueprint HA cannot fill in). **Better no mark than a wrong one:** `unknown` marks nothing
  either.
- **Measured** (lab, throwaway HA 2026.12.3 and 2025.8.0, the same in both): `trace/get` carries
  `config`, `trace/list` does not. It is exactly what `automation/config` hands out at that time:
  filled in from the blueprint, without `use_blueprint` (that stands in `blueprint_inputs`), keys as
  the file has them (no `conditions` when the file has none). After a new blueprint version (file
  replaced, automations reloaded), another value or an edited flow the old run keeps its old config:
  `older`; a run after the change: `current`; only another name plus `trace.stored_traces`:
  `current`. After a restart of 2026.12.3 the kept runs came back with their config. A single item written by
  hand (`trigger`, `condition`, `action`, `if`, `then`, `sequence` as one mapping, Session 213 on
  2026.12.3): the paths are those of a list of one (`trigger/0`, `condition/0`, `action/0/if/condition/0`,
  `action/0/then/0`, `action/0/sequence/0`), the run and `automation/config` keep the single item as written,
  and after a save in HA's editor (lists, today's keys) a run with lists has the same paths.
- **Frontend:** `traces.fitOf(run)` (`tracesStore`, rule in `utils/runs/runFit.ts`) gates every
  place that puts a run on blocks: `EntryFlowTab` (a flow of its own), `useBlueprintRun` (the
  blueprint's flow), the "Verlauf" tab (`useRunHistory.states`; `RunHistoryView` shows the sentence
  `fitNote` instead of the blocks) and `useRunTexts.startText` (a trigger by its number only on the
  flow it counted in; otherwise the run says "Gestartet"). Only `current` marks. `RunOverlayBar` (prop
  `fit`) and the tab say why instead of "Die Bausteine zeigen, was dabei passiert ist."
  (`useRunTexts.fitText`); "Im Ablauf zeigen" stays.
- **The flow shown, not the flow HA had** (0.17.3, counter-review finding 1): the backend compares with
  the config HA hands out when the runs are read and sends it along (`todaysConfig`, docs/api.md). Right
  after a save (`save()` shows HA's answer at once) or a change in HA (`refreshFlow` answers before the
  runs, which follow the entries) the flow tab shows a newer flow for a moment, and the runs' paths
  would lie one block off. `fitOf` says:
  - `unsaved` while the flow shown has unsaved edits of its blocks (`editedFlow` against `flow`) or
    unsaved values of its blueprint (`drafts.blueprintValues`): `history.configAtRun.unsaved`. An edit
    of the head (name, mode, description) moves no block and keeps the marks.
  - the backend's `configAtRun` only while `todaysConfig` has the same blocks as the flow shown
    (`isSameBlocks`: triggers, conditions, actions, sequence in both spellings, key order aside, the
    head left out);
  - otherwise `rereading` while runs or flow are being read (`history.loading`), else `older` (or
    `unknown`): the flow shown is not the one the run was found to have run.
  A new flow that does not fit the runs reads them again at once (a watch in `tracesStore`, only on a
  new flow, so no loop). Right after a save HA may still hand out the flow before it (it reloads in the
  background): then the runs fit only after the next read, the live message of HA's reload; until then
  nothing is marked and the bar says the flow changed.
- **Saved values of a blueprint** (Session 214, finding A): after "Werte speichern" or "Wert eintragen …"
  the values page shows the new values at once, HA's filled-in flow (`editorStore.flow`) and the runs
  follow only after HA reloaded it (live message). `useValuesSave` calls `traces.noteValuesSaved`, which
  keeps the flow shown then; while it is still shown no run fits (the bar says the flow changed, or
  "Durchläufe werden geladen …" while they are read), and no run is read again for it. The wait ends with
  the first flow whose whole config differs (values may stand in `variables`, so not only the blocks
  count) or another entry; then the watch reads the runs again. HA's old flow answered again during
  its reload keeps it waiting. Without a live connection nothing is marked until the entry is opened
  again with HA's new flow.
- **Not covered:** values that change nothing in HA's filled-in flow (an ingredient the blueprint does
  not use) keep the wait until another flow arrives: no mark where one would be right (safe side).

## Rules

- **Password helpers** (0.18, [helpers.md](helpers.md#password-helpers); `traces/hidden-run-values.ts`): the value
  of such a helper stays out wherever we know its place. A run it started has `from`/`to` null and `isStateHidden` ("PIN: Wert verdeckt"); a
  condition that names it anywhere in its block, also as the value to compare with, has `state: ""` and
  `isStateHidden` ("Erfüllt: Wert verdeckt"). A block that cannot be found in the flow counts as naming it. In a
  flow with such a helper everything HA quotes in an error becomes '…': HA quotes the value there.
- **Values we know are left out of every error** (`traces/struck-values.ts`, also in the check-up and where HA
  only has a run's summary left): what the hidden helpers have right now, and what the same run went from, to or
  compared. HA also writes a value without quotes ("Value 9999 for number.x is outside valid range"), and a script
  that only got it as a field names no helper. Only whole words from three characters on: "1" or "a" would take
  the text apart, and the gaps would tell the value. **What may still show:** a value of one or two characters; one
  the helper no longer has, in a flow that does not name it; one HA changed before it wrote it down ("0042"
  as 42, joined to other letters, upper case).
- **Under an error that lost a part stands one sentence** ("Teile der Meldung sind verdeckt: …",
  `hiddenErrorNote` in `useRunTexts.ts`): in the history (run and step), on the block and in the check-up. Only when
  the text really changed (`isErrorHidden`), not for every flow with such a helper, and not where our own words stand
  in the place of HA's. It says "can hold", because a helper HA no longer knows counts as a password too.
- **A step's result is built anew** from the fields the page reads (`result`, `choice`, `delay`, `wait`, what a
  condition compared). HA's own holds more, e.g. the data of a service call. A new use of a field needs it added in
  `shownStepResult`.
- "Die letzten 20 merken" is `RunKeepMore.vue`: writing the config makes HA reload the flow, so while it
  runs the line under the button says „Läuft gerade: Merken bricht den Durchlauf ab“ before the click
  (0.17.3, Fund 114; a hint, never a lock).
- **A flow disabled in HA** (0.17.3, Fund 110): the tab lists the runs HA still has of it (HA keeps them,
  seen on 2026.12.3). Without any, the empty note does not promise a next run: "Kein Durchlauf gespeichert.
  Die Automation ist deaktiviert: Home Assistant startet sie nicht, bis du sie wieder aktivierst."
  (`history.empty.automationDisabled` / `scriptDisabled`, chosen in `useRunHistory.emptyText` by
  `entry.isDisabled`, the registry, never a state). A flow HA no longer finds answers `404 FLOW_GONE`:
  the tab asks to open it again and the store logs no error (`tracesStore`, like `editorStore`).
- "Die letzten 20 merken" (`MORE_RUNS`) only sets `trace.stored_traces` in the flow's config file
  (backend max `MAX_STORED_TRACES`). It is offered only for editable flows **without unsaved edits**
  (saving the config would otherwise mix with the draft). The state before stays as a version of its
  own (`keepVersionBefore`, docs/features/versions.md), so the way back is there also right after a
  save in HomeAce. Flows outside `automations.yaml` /
  `scripts.yaml` → `FLOW_NOT_EDITABLE`.
- New automations and scripts keep as many runs as set under Einstellungen → Bearbeiten → "Durchläufe
  merken" (`settings.storedTraces`, choices in `constants/traces.ts`). Right after creating, the same
  call writes `trace.stored_traces` (`keepRunsAsSet` in `useCreateActions`). With HA's default (5)
  nothing is written, so the config stays as HA would create it.
- The demo has invented traces: `backend/src/demo/demo-traces.ts`. "Ausführen" adds a run by hand that
  runs for 2 s, or as long as its top-level delays (at most 1 h), and then counts each top-level action
  as done (`fake-ha/runs.ts`, the demo runs nothing); it keeps `trace.stored_traces` runs (5 without),
  like HA. The mode counts as in HA (0.17.2): `single` and a full `queued` / `parallel` refuse a start
  (a run "failed_single" / "failed_max_runs" in the history, the state stays), `restart` ends the old
  run, `queued` waits. Switching off, saving a change and deleting end the runs.
- **Who started a run** (`start.by`, `startedBy` in `trace-mapper.ts`): a step `trigger/N` → `trigger`.
  A run by hand ("Ausführen", `automation.trigger`) has the step `trigger` **without a number** and a
  `parent_id` (the context of the service call), so that step is checked before the context →
  `user` ("Von Hand gestartet"). HA calls it "manually triggered" too, also when an action called
  `automation.trigger`; we cannot tell these apart. Otherwise `parent_id` → `flow` (a script started by
  an automation or script), `user_id` → `user`, else `unknown`. Seen on HA 2026.12.0b1; HA has worked
  like this for a long time.
