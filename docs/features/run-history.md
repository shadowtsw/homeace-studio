# Run history

The "Verlauf" tab of automations and scripts: HA's traces as runs by day. The selected run is shown block
by block, and "Im Ablauf zeigen" puts it on the flow.

## Where what lives

| What | File |
| --- | --- |
| `GET /api/traces/:entityId`, `PUT /api/traces/:entityId/stored` (keep more runs) | `backend/src/traces/traces.controller.ts`, `traces.service.ts` |
| HA trace → `Run` (result word, what started it, steps in time order) | `backend/src/traces/trace-mapper.ts` (pure) |
| Tab: runs by day, selected run step by step, "Die letzten 20 merken" | `frontend/src/components/history/RunHistoryView.vue`, `RunHistoryItem.vue` (one run in the list), `RunResultDot.vue` (result icon), `RunStepRow.vue`; loading, selection, day groups and "merken" in `frontend/src/composables/useRunHistory.ts`, result icons and colors in `constants/traces.ts` |
| Bar above the flow while a run is shown on it | `frontend/src/components/history/RunOverlayBar.vue` |
| Run → state per display block (`fired`, `passed`, `failed`, `notReached`, …) | `frontend/src/utils/runs/runStates.ts` (`tracePathOf`, `runStatesFor`) |
| Durations and times | `frontend/src/utils/runs/runTime.ts` |
| Store: runs of the open entry, `shownRunId`, `showings` (counts each "Im Ablauf zeigen") | `frontend/src/stores/tracesStore.ts`, `services/tracesService.ts` |
| Texts per run state, and per run (start, duration, list line, day, when); a state stands beside its word when "war" and "verlangt" read the same (0.17.0, Fund 43) | `frontend/src/composables/texts/useRunTexts.ts` |

## Flow

1. `RunHistoryView` (through `useRunHistory`) loads on mount and on entity change (`tracesStore.load`). The store drops answers for
   an entry that is no longer open. After live changes, `refresh()` reloads quietly, because a running
   run may be done now. A run starting or ending changes no state in HA, only attributes: the live
   message `run` (see [live-updates.md](live-updates.md)) calls `refreshRuns(entityId)`, which reloads
   quietly when exactly this entry's runs are loaded. A picked run stays picked, a running one turns
   "Durchgelaufen", a new one appears on top (and is shown while none is picked, as always); a run
   "Im Ablauf zeigen" follows on the flow. Answers come in order: an older one never replaces a newer.
2. The backend reads `trace/list` (summaries), then `trace/get` for the runs it shows. If HA dropped a run
   meanwhile, the summary has to do. `trace/list` needs a `domain`; HA refuses it without one, so
   the check-up (`HomeSnapshotService`) asks once for automations and once for scripts.
3. "Im Ablauf zeigen" → `traces.showOnFlow(runId)` and the tab switches to the flow. `EntryFlowTab` computes
   `runStatesFor(run, displayFlow)` and passes it to `FlowView`, which provides it (`FLOW_RUN_STATES`) to
   every `FlowBlock`. Opening another entry resets it. The folded blocks it reached open (`useRunFolds`)
   and stay open after "Ausblenden", which only takes the marks away (0.17.1, Fund 46); what the user
   folds meanwhile stays folded while the run goes on, see
   [flow-editor.md](flow-editor.md#folding-and-descriptions-0170-funde-16-and-17).
4. Block ids (`actions.2.then.0`) map to HA's trace paths (`action/2/then/0`) with `tracePathOf`.
5. The triggers of a "Warten bis" (`wait_for_trigger`) have no steps of their own: HA files the trigger it
   waited for on the wait step, `{ wait: { remaining, completed, trigger: { idx: "1", id, … } } }`, and
   `trigger: null` while it waits, after the time ran out (with `continue_on_timeout: false` the step also
   has `timeout: true` and the error `TimeoutError`) and when the run was stopped. `idx` counts like the
   triggers of an automation (those in a list one after the other, `flatTriggers`), an own `id` does not
   matter. `runStatesFor` marks that trigger "fired", the others "notFired", all "running" while the run
   waits there; a list fired when one of its triggers did (0.17.0, lab HA 2025.8.0 and 2026.12.2, same
   shape in both). Before, every one of them was "Nicht erreicht".

## Rules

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
