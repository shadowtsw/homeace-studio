# Live updates

The UI follows changes made in HA (or by an AI plan) without a reload: the backend listens to HA events,
debounces them and tells every browser over Server-Sent Events. The browser then reloads quietly.

## Chain

```text
HA WebSocket ──state_changed, *_registry_updated──► LiveService (isRelevantChange)
   ──debounce 500 ms, shared──► GET /api/events (SSE, LiveController, heartbeat as own event type)
   ──► useLiveUpdates (VueUse useEventSource, autoReconnect)
        → entriesStore.refresh()   → useStudioLoading watch → cleanup, check-up, dependencies, traces, entry areas
        → editorStore.refreshFlow() → hasRemoteChange if a draft's base differs
                                      (saving checks base in the backend: 409 FLOW_CHANGED_IN_HA)
        → lookups.loadEntities(true) → only while plain entities are shown (filter "Entitäten")
        → ai.loadPlans()
tab visible again → entries, folders and AI plans reload once (events may have been missed)

run of an automation or script started or ended (only `current` / `last_triggered` change, state stays)
   ──LiveService.runEntityOf──► runs$ (debounce 500 ms per entity) ──► SSE {"type":"run","entityId":…}
        → only if that entry is open and its runs are loaded: tracesStore.refreshRuns (nothing else)

event too large to read (answer limit) ──HaConnectionService.onEventDropped──► LiveService.skipped$
   ──debounce 500 ms──► SSE {"type":"skipped"} ──► useLiveUpdates.hasSkippedMessage (nothing reloads)
        → AppTopBar: "Verbunden" instead of "Live", tooltip connection.skipped, until the page reloads
```

## Where what lives

| What | File |
| --- | --- |
| Which events count | `backend/src/live/live-events.ts` (`LIVE_EVENT_TYPES`, `isRelevantChange`, `runEntityOf` for runs) |
| Subscribing, debounce, `notify()` for own changes, `runs$` | `backend/src/live/live.service.ts` |
| SSE endpoint | `backend/src/live/live.controller.ts` |
| HA subscriptions and reconnect | `backend/src/ha/ha-connection.service.ts` (`subscribe`) |
| Browser side | `frontend/src/composables/useLiveUpdates.ts` (returns `isLive` and `hasSkippedMessage` for the top bar) |
| Skipped events: dropped, reported, shown | `ha-connection.service.ts` (`dropIfTooLarge`, `onEventDropped`), `live.service.ts` (`skipped$`), `AppTopBar.vue` |
| Snapshot cache cleared by live changes | `backend/src/snapshot/home-snapshot.service.ts` |

## Rules

- Registry events always count. `state_changed` counts only for shown domains (automation, script,
  scene, HA-managed helpers) and only when the **state** changes. Attribute-only changes like
  `last_triggered` do not count, and neither do sensors or config-entry helpers, which change constantly.
- **Runs (0.17.0):** a run's start and end change only the attributes `current` (running runs) and
  `last_triggered` of the automation or script, its state stays `on` (lab HA 2025.8.0 and 2026.12.2).
  That is its own narrow message `run` with the entity id, debounced per entity, and it reloads only
  the runs of that entry when it is open and its runs are loaded (history tab, or a run "Im Ablauf
  zeigen"). Never `entriesStore.refresh` for a run: homes with automations running every second
  would reload the whole app all the time. An older answer never replaces a newer one (start and end
  close together). A real state change (a script turns `on` while it runs) is a normal change.
- **Values of entities (0.17.0, Fund 12):** `state_changed` of every domain also feeds the narrow
  message `states`: `liveStateOf` takes the state (cut to 255) and only short fixed attributes
  (`unit_of_measurement`, `device_class`, `event_type`, each cut to 100; lists, pictures and other
  attributes never). `LiveService` keeps the newest value per entity and sends one batch every 2 s
  (`LIVE_STATES_MS`), only while a browser has the event stream open (`listen` / `unlisten` from the
  controller; with none, nothing is collected or sent) and only when something changed. At most 300 per
  batch (`LIVE_STATES_MAX`), the ones changed last; more set `isTrimmed`. The browser reads it into
  fresh objects (`utils/live/liveStates.ts`, allow-list, at most 300) and applies it only while the
  entity list (`studio.isShowingEntities`) or an entity's details are open: `lookupsStore.applyStates`
  writes state, unit, device class and event type into the loaded entities in place (only changed rows
  draw again, no `loadEntities`); the open details read their entity again when it is in the batch. A
  trimmed batch still brings the values changed last; the open list reads all at most every 30 s for the
  rest (`STATES_RELOAD_MS`). Why 2 s: a sensor reporting every second costs each browser one small
  message per 2 s instead of a reload per change, and "Heute, 23:47" stays as fresh as HA's "vor 9
  Sekunden" needs. An event entity's last event (`eventType`, only for `event.*`, as in the entity
  list) comes along, so "2_short_release · Heute, 23:47" (finding 11) follows too.
- **Event values (0.17.0, Fund 18):** an event entity also brings `eventValues` (what the last event
  sent besides its kind: other attributes than `event_type`, `event_types` and HA's own, only text, at
  most 10 keys, a value over 255 characters drops them all; `lookups/event-values.ts`) and `events`, every
  real event since the last batch, oldest first, at most 10 (`mergeLiveStates` in `LiveService`). One
  value per entity would lose "press" when "press_release" follows within the 2 s. An entity going
  unavailable or coming back is no event. The browser hands every batch to `eventValuesStore.learn`
  before the visibility check: the flow editor's value menu (live learning, see
  [flow-editor.md](flow-editor.md)) shows a value pressed now even when the entity list is closed.
- Changes that do not come from HA (a new AI plan) call `LiveService.notify()`.
- An event too large to read (64 MB, [architecture.md](../architecture.md), "Answer limit") is never parsed,
  so nobody knows whether it changed something shown. It is not silent (owner 11.12.): the top bar says
  "Verbunden" instead of "Live", and its tooltip says a change may be missing and a page reload shows the
  current state. **Nothing reloads for it** (an integration that keeps sending too much would reload in a
  loop), and the hint stays until the page reloads: no quiet reload reads everything an event can change
  (areas, floors, labels and tags load once; every state only while plain entities are shown). Caches
  (home snapshot) read again, as after any change. A late answer to a request already given up counts not.
- The entity list reloads in full (every state), so `lookupsStore.loadEntities` runs one load at a
  time: fresh reloads asked for meanwhile become a single one after it. An older answer never
  overwrites a newer one, and a busy HA does not pile up requests. Sending the changed states along
  instead of reloading is a planned later step.
- **One source for names (finding 10, 0.17.0):** the name of an entry (automation, script, scene,
  helper) is the one the list has (`entriesStore`). The entity list takes it over on every change of
  the list and after each load (`withEntryNames` in `utils/entries/entryNames.ts`, watched in
  `lookupsStore`), without reading HA again. So everything that names entities from `lookups`
  (blocks dragged into a flow, chips, pickers, the scene picker, group members, blueprint tiles,
  formulas, run texts) follows a rename in "Eigenschaften", the rename dialog or HA (live) at once.
  Before, a script duplicated and renamed showed "… (Kopie)" in a block dragged into a flow. Plain
  entities have no entry; renaming one in its details reads the entity list again (`useEntityActions`).
  In the open flow the entry names (`lookups.entryNames`) win last, also over the `entityNames` the
  flow brought from the backend when it was opened (`useDisplayFlow`), so blocks it already had follow
  too, with an unsaved draft as well.
- The open flow (`editorStore.refreshFlow`) follows the same rule: an older answer, or one asked before
  the last save, never replaces a newer flow. Own saves send a live message too, and HA may still
  answer the old config to the reload it starts; for at most 30 s, then the open flow is read once more
  (0.17.0). Details: pitfall "late answers after saving" in [flow-editor.md](flow-editor.md#drafts-and-saving).
- `HaConnectionService` reconnects every 5 s while subscriptions exist and subscribes again. **A command
  that reconnects first** (a click within those 5 s) sends every subscription again before itself, all at
  once (0.17.3, Session 126 finding 3; `resubscribeAll`, run by `connect`): HA handles a connection's
  messages in order and registers a subscription at once, so what the command causes is heard. Before,
  the events of up to 5 s after a drop were lost, and "Ausführen" waited 15 s for a start it never saw.
  `onRestored` runs once they are back, whoever connected; a subscription added meanwhile goes with them.
- Every quiet reload must keep what the user is doing: drafts stay, forms keep the user's edits
  (see [../ui/detail.md](../ui/detail.md)), and selections stay.
- Except when the open entry is gone: a quiet reload without it closes its details with a message, and the
  entity list reloads once even while "Entitäten" is not shown (0.17.0, see
  [../ui/detail.md](../ui/detail.md#when-the-open-entry-is-gone-0170)).
- A quiet reload's answer can arrive after a save and bring the version before it. The save guard keeps
  that from reaching HA: flows (see [flow-editor.md](flow-editor.md), "Save guard"), scenes and the
  settings tabs of helpers since 0.17.0 ([scenes.md](scenes.md), [helpers.md](helpers.md)).
