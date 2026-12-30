# Live updates

The UI follows changes made in HA (or by an AI plan) without a reload: the backend listens to HA events,
debounces them and tells every browser over Server-Sent Events. The browser then reloads quietly.

## Chain

```text
HA WebSocket ──state_changed, *_registry_updated──► LiveService (isRelevantChange)
   ──debounce 500 ms, shared──► GET /api/events (SSE, LiveController, heartbeat as own event type)
   ──► useLiveUpdates (VueUse useEventSource, autoReconnect; in HomeAce's own container useLiveStream:
        fetch with the session header, see docker-login.md)
        → entriesStore.refresh()   → changeCount goes up → useStudioLoading → cleanup, check-up, dependencies, traces,
                                      entry areas, batteries, blueprints
        → editorStore.refreshFlow() → hasRemoteChange if a draft's base differs
                                      (saving checks base in the backend: 409 FLOW_CHANGED_IN_HA)
        → lookups.loadEntities(true) → only while plain entities are shown (filter "Entitäten")
        → ai.loadPlans()
   ──the same with isSwitchOnly: true──► entriesStore.refresh({ switched: ids })
        → entriesStore.switched → useStudioLoading → check-up (an automation or script among them),
                                  runs (the open entry among them), nothing else
        → open entity details and shown plain entities as above; not the flow, not the plans
every message, before anything else → detailCacheStore.markStale: what the details remember of it is old
                    (table in detail-cache.md)
tab visible again → entries, everything made from them, the open flow, folders and AI plans reload once (events may
                    have been missed)
once a minute while the page is visible → what HA does not tell: cleanup, check-up, dependencies, traces, entry areas,
                    batteries and the open flow, not the entries and not the blueprints
stream open again after it was cut off → the same as "changed": what HA sent meanwhile was never heard
a list that fails after "changed" (no answer, 502 to 504) → LIST_STATE.outdated, useListRetry asks again

run of an automation or script started or ended (only `current` / `last_triggered` change, state stays)
   ──LiveService.runEntityOf──► runs$ (debounce 500 ms per entity) ──► SSE {"type":"run","entityId":…}
        → only if that entry is open and its runs are loaded: tracesStore.refreshRuns (nothing else)

members of a group or a device class may have changed (entity registry event; a state appears or
goes; attribute `entity_id` or `device_class` differs, any domain)
   ──changesGroupClasses──► LiveService.groups$ (debounce 500 ms, shared) ──► SSE {"type":"groups"}
        → only while blueprint values are open (`fillStore.session`): lookups.loadEntities(true);
          without them it is remembered, and the next ones opened read the list once

event too large to read (answer limit) ──HaConnectionService.onEventDropped──► LiveService.skipped$
   ──debounce 500 ms──► SSE {"type":"skipped"} ──► useLiveUpdates.hasSkippedMessage (nothing reloads)
        → AppTopBar: "Verbunden" instead of "Live", tooltip connection.skipped, until the page reloads
```

## Where what lives

| What | File |
| --- | --- |
| Which events count | `backend/src/live/live-events.ts` (`LIVE_EVENT_TYPES`, `isRelevantChange`, `runEntityOf` for runs, `changesGroupClasses` for what a group counts as in a blueprint) |
| Which entities a change touched (`ids` of the message `changed`, 0.18) | `backend/src/live/live-changes.ts` (`changedIdsOf`, `mergeIds`, at most 50) |
| Whether something was only switched (`isSwitchOnly` of the message `changed`, 0.18) | `backend/src/live/switch-only.ts` (the rule for one event), `live-changes.ts` (`liveChangeOf`, `mergeChanges` for a burst) |
| Subscribing, debounce, `notify()` for own changes, `runs$`, `groups$` | `backend/src/live/live.service.ts` |
| SSE endpoint | `backend/src/live/live.controller.ts` |
| HA subscriptions and reconnect | `backend/src/ha/ha-connection.service.ts` (`subscribe`) |
| Browser side | `frontend/src/composables/useLiveUpdates.ts` (returns `isLive` and `hasSkippedMessage` for the top bar) |
| Whether a fresh list is news of a real change or only of a switch, and what is still owed | `frontend/src/stores/listNews.ts` (`changeCount`, `switched` of `entriesStore`) |
| The requests for the entries: `load`, `refresh`, whether one is on its way, "Keine Verbindung" | `frontend/src/stores/entryList.ts` (used by `entriesStore`) |
| What loads after which news | `frontend/src/composables/studio/useStudioLoading.ts` (its table as a test: `__tests__/reloading.spec.ts`) |
| Skipped events: dropped, reported, shown | `ha-connection.service.ts` (`dropIfTooLarge`, `onEventDropped`), `live.service.ts` (`skipped$`), `AppTopBar.vue` |
| Snapshot cache cleared by live changes, and by the minute of a page (`renew`) | `backend/src/snapshot/home-snapshot.service.ts` |

## Rules

- Registry events always count. `state_changed` counts only for shown domains (automation, script,
  scene, HA-managed helpers) and only when the **state** changes, or a text helper becomes a password or none any more. Attribute-only changes like
  `last_triggered` do not count, and neither do sensors or config-entry helpers, which change constantly.
- **Only switched (0.18):** `isSwitchOnly` is an allow-list; what it does not know is a real change. True for a
  `state_changed` whose two states are there, neither `unavailable`, and whose attributes are the same but for the ones
  HA changes with the state (`VALUES_OF_SWITCHING`: `current`, `last_triggered`, `last_action` of automations and
  scripts, the times of a running timer, the parts of a date). Measured on HA 2025.8.0 and 2026.12.3 by saving, reloading and
  switching every kind: an automation, script or scene that is saved goes `unavailable` for a moment and comes back;
  every helper that is saved changes one of its other attributes or its registry entry. **Schedules never count as only
  switched:** saved with other times they turn on or off and change only `next_event`, just as when their time comes.
  One other event in the burst, more than 50 entities, an AI plan or a reconnect to HA makes it a real change.
  A future HA may save differently, so this is checked with every release ([ha-compatibility.md](../ha-compatibility.md),
  "Only switched or saved").
- **What a switch loads (0.18):** the entries alone; for an automation or script also the check-up (it says which
  automations are off and which runs failed, and a script that ran says so only this way), and its runs when it is the
  open entry. A message without `isSwitchOnly: true` or without readable `ids` is a real change and loads everything.
  Before, every lamp switch in HA (as a helper or a scene) cost 10 requests and some 260 questions to HA per open page.
- **Never watch `entriesStore.entries` to load something (0.18):** the array is a new one with every answer, a star or
  a click on a switch. Watch `entriesStore.changeCount`: it goes up when more than a state may have changed.
  Whoever changes entries in the list without reading it calls `news.tell()` (new name, new entity ID, a refused move).
- **A real change stays owed until it is shown (0.18):** the news belong to the list, not to one request. A switch
  that overtakes a change, an answer that never came or a page that was cut off lose nothing: the next answer counts
  for all that was asked before it, and a load that failed is asked for again with the next message or minute
  (`loadIfOwed`, `refreshFlowIfOwed`).
- **A clock never overtakes the list (0.18):** the minute and `useListRetry` ask for the entries only while no request
  for them is on its way (`refreshIfIdle` in `stores/entryList.ts`), and never again for a list over the answer limit.
  A `load` (page start, "Erneut versuchen") that fails is said ("Keine Verbindung") also when a live message overtook
  it, as long as no answer is shown since. The other way round its good answer counts when only the quiet request
  beside it failed: it waits for the newer one and is shown should that fail; what the failed one was asked for stays
  owed. Before, a minute that struck while HA hung took the message away, and the page
  stood there as connected with 0 entries.
- **What HA does not tell comes once a minute (0.18):** a lamp out of reach, an automation whose run failed, a device
  renamed or moved, new members of a group: no relevant change says so. Until 0.17 all of it came along with the next
  switch of whatever helper; since a switch loads less, `useStudioLoading` (`loadUnheard`) reads it every minute, only
  while the page is visible. The backend shares one reading of the home for 20 s (`SNAPSHOT_CACHE_MS`); the minute first
  tells it to read again when that one is older than 5 s (`POST /api/snapshot/renew`, `MINUTE_READING_MAX_AGE_MS`), so
  it takes 65 s at most, and pages whose minutes strike close together still share one. Only the first look after opening
  the page or coming back to it may be up to 20 s old; the next one is a minute later. Blueprint files put into HA's
  folder by hand come with the next real change or when the page is visible again: reading them costs HA one question
  per file.
- **Runs (0.17.0):** a run's start and end change only the attributes `current` (running runs) and
  `last_triggered` of the automation or script, its state stays `on` (lab HA 2025.8.0 and 2026.12.2).
  That is its own narrow message `run` with the entity id, debounced per entity, and it reloads only
  the runs of that entry when it is open and its runs are loaded (history tab, or a run "Im Ablauf
  zeigen"). Never `entriesStore.refresh` for a run: homes with automations running every second
  would reload the whole app all the time. An older answer never replaces a newer one (start and end
  close together). A real state change (a script turns `on` while it runs) is a normal change.
- **Values of entities (0.17.0, Fund 12):** `state_changed` of every domain also feeds the narrow
  message `states`: `liveStateOf` takes the state (cut to 255; of a password helper only `isStateHidden`,
  [helpers.md](helpers.md#password-helpers)) and only short fixed attributes
  (`unit_of_measurement`, `device_class`, `event_type`, each cut to 100; lists, pictures and other
  attributes never). `LiveService` keeps the newest value per entity and sends one batch every 2 s
  (`LIVE_STATES_MS`), only while a browser has the event stream open (`listen` / `unlisten` from the
  controller; with none, nothing is collected or sent) and only when something changed. At most 300 per
  batch (`LIVE_STATES_MAX`), the ones changed last; more set `isTrimmed`. The browser reads it into
  fresh objects (`utils/live/liveStates.ts`, allow-list, at most 300) and applies it to the entities only while the
  entity list (`studio.isShowingEntities`) or an entity's details are open: `lookupsStore.applyStates`
  writes state, unit, device class and event type into the loaded entities in place (only changed rows
  draw again, no `loadEntities`); the open details read their entity again when it is in the batch. A
  trimmed batch still brings the values changed last; the open list reads all at most every 30 s for the
  rest (`STATES_RELOAD_MS`). Why 2 s: a sensor reporting every second costs each browser one small
  message per 2 s instead of a reload per change, and "Heute, 23:47" stays as fresh as HA's "vor 9
  Sekunden" needs. An event entity's last event (`eventType`, only for `event.*`, as in the entity
  list) comes along, so "2_short_release · Heute, 23:47" (finding 11) follows too.
- **On or off of a group or template helper (0.18, Fund 138):** a new state of a helper HA does not manage itself
  (`hasOnlyLiveState`: group, template, "Schalter als …") is no change for "changed", so the list of entries takes it from
  the same `states` batch, at most 2 s old and whatever is shown: `entriesStore.applyStates` writes only the state, in
  place, without a request and without raising `changeCount` or `switched`. A value that comes while the list is being
  read is written over that answer once more, which may be older. Before, the row changed only with the next change of
  something else. In a batch cut to 300 values a group may be missing; then it follows with its next change or the next
  reading of the list.
- **Event values (0.17.0, Fund 18):** an event entity also brings `eventValues` (what the last event
  sent besides its kind: other attributes than `event_type`, `event_types` and HA's own, only text, at
  most 10 keys, a value over 255 characters drops them all; `lookups/event-values.ts`) and `events`, every
  real event since the last batch, oldest first, at most 10 (`mergeLiveStates` in `LiveService`). One
  value per entity would lose "press" when "press_release" follows within the 2 s. An entity going
  unavailable or coming back is no event. The browser hands every batch to `eventValuesStore.learn`
  before the visibility check: the flow editor's value menu (live learning, see
  [flow-editor.md](flow-editor.md)) shows a value pressed now even when the entity list is closed.
- **Open tabs in the background load nothing (0.18):** only the shown detail is mounted and asks. A tab behind it
  holds no data of its own: the news moves its ID or closes it with the lists (`useGoneEntries`), and it reads when
  it is shown, from what was kept first ([detail-cache.md](detail-cache.md)). Keep it that way: five tabs must not
  cost five times the requests ([detail-tabs.md](detail-tabs.md)). A store that stays loaded for one entry and reads
  again by itself lets go of it when another is shown (the runs: `tracesStore.leave`, watched in `useStudioLoading`).
- **HA has started (0.18):** `homeassistant_started` counts as a relevant change. What HA knows only as a state
  (YAML without `id`) is kept in the lists while HA starts; the read after this event shows what is really there.
- **An answer says it (0.18):** `409 ENTRY_HANDED_ON_…` (an entity ID is another entry's by now) means that this page
  missed a change: both lists are read again, once for several answers at the same time (`services/otherEntryWatch.ts`).
  Not the open flow: its entity ID may be the other entry's until the list has moved it.
- **The connection is back (0.18):** `HaConnectionService.onRestored` counts as a change too. What HA sent while it was
  down was never heard, and a home that starts without a change of its own would go on showing what is gone.
- **Not whole, so read again (0.18):** while a list came from a starting HA, the page asks for it again by itself
  (`composables/studio/useListRetry.ts`: after 5 s, then ever later, at most every 60 s). HomeAce and HA started
  together: the page's own connection was gone just when the message about the start went out. A list over the answer
  limit is not asked for again that way (`isTooLarge` in `stores/haListHead.ts`). The list of entries is, by the next
  live change. The entity list follows live changes only while "Entitäten" is shown (`useLiveUpdates.take`); else it
  is read again on another occasion: an entity picker that opens while no entity list is there yet, an action that
  reads it (properties of an entity, a move, a new entity ID) or F5. Until then a kept tab of a lamp
  stays "Wird geladen …".
- **A detail that failed loads again by itself (0.18):** HA hands out its lists seconds before its flows (measured on
  HA 2026.12.3: list after 6.3 s, the config of an automation after 9.7 s), so a page reloaded in that time showed
  "konnte nicht geladen werden" for good. `composables/studio/useLoadAgain.ts` tries once more with every fresh list of
  entries, quietly: the error stays until the answer is there. No timer, so nothing goes in a circle. Only for what
  passes (`isPassing` in `services/api.ts`: no answer, 502 to 504; for a flow also `FLOW_GONE` while its entry is
  listed; for versions any error while HA says it is starting). It serves the flow, block names and words of device
  blocks (`useDisplayFlow`), an entity's properties, versions, areas/floors/labels/tags (`lookupsStore`) and the forms
  of scenes, helpers, templates, groups and blueprint values (`composables/forms/useSettingsLoad.ts`, their one
  loader). A form HA answered while it was starting loads once more when it is done, too: a scene named its lamps by
  their entity IDs until then, because their integration was not there yet. Dependencies, runs and the lists had their own way before.
- **What a group counts as in a blueprint (0.17.3):** a group fits a blueprint's filter by the
  device classes of its members (`memberClasses` on the entities, see
  [blueprints.md](blueprints.md), "Groups fit by their members"), and they come only with the entity
  list. Changing a group's members in HA is no relevant change (a group of sensors is no shown
  domain: HA takes the group away and brings it back, state `unavailable` in between), so it has
  its own narrow message `groups`, like a run. `changesGroupClasses` counts, whatever the domain:
  every `entity_registry_updated` (a member deleted, disabled, shown as another class), a state
  that appears or goes, and a `state_changed` whose attribute `entity_id` (the members HA lists;
  none while the group is unavailable or reloads) or `device_class` differs between old and new.
  A new value alone never counts (a motion sensor or its group turning on: the list is the same,
  compared item by item, HA sends a fresh one with every event). One message after a burst (the
  same debounce, 500 ms). The browser reads the entity list again (`lookups.loadEntities(true)`,
  one load at a time as always) **only while blueprint values are open** (`fillStore.session`: a
  form being filled in, or a finished entry's tiles); the lists and the open flow do not reload for
  it. Without them it only remembers the signal (`lookups.missGroups()`), and the next blueprint
  values opened read the list once (`lookups.catchUpGroups()`): a group changed in HA while its
  settings were open is right when the blueprint's entry is opened afterwards. A finished entry
  does so when its values open (the watcher in `useLiveUpdates`); a form does so before it opens
  (`blueprintFillStore.start` awaits it), because it suggests values from the list right then.
  The marker lives in `lookupsStore` beside the load; any fresh read of the list that starts
  after the signal settles it. A read that was already on its way when the signal came runs once
  more (its answer may be old), and whoever waits gets the second answer. A read that fails
  settles nothing: the signal stays owed for the next one. Saving a group in HomeAce
  reads the list itself (`groupDraftsStore.sendEdit`); HA may still be reloading the group then,
  and the message that follows brings the final answer. With the filter "Entitäten" on and blueprint
  values open, a registry event reads the list twice in a row (once for `changed`, once for
  `groups`); that is accepted.
- **A change while something is still loading (0.18):** check-up, trash, batteries, blueprints, clean-up, areas, AI
  plans, folders and the areas, floors, labels and tags to pick from load through `stores/freshLoad.ts`: one request at a time, and whoever asks during one gets the answer of a second
  one after it. Before, a change during a slow check-up kept the state from before it until the next change, and an older
  clean-up or area answer could replace a newer one. A failed load stays owed (`loadIfOwed`). What belongs to the
  open entry or entity (dependencies, details of an entity) goes through `stores/freshLoadOf.ts`: the same per entry, and
  another one never waits for the answer about the one before. A save in the details outranks an answer asked for before
  it. So the minute never overtakes a slow request, and its failure is said and stands until an answer is here; before,
  the spinner of the dependencies turned for good. Runs and versions go the same way since the details remember their
  answers ([detail-cache.md](detail-cache.md)).
- Changes that do not come from HA (a new AI plan) call `LiveService.notify()`. So does an entry deleted in HA once it is
  in the trash (0.18, `VersionsService.sweepTrash`): HA's own message goes out after 0.5 s, the compare that puts it there
  runs after 2 s, and the page would show "Kürzlich gelöscht" without it for up to a minute. No loop: nothing listens to
  `notify` that compares, and an entry comes into the trash only once.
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
