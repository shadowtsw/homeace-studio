# Entry actions

Everything you can do to one entry outside its editor tab: run, switch, favorite, note, rename (name and
entity ID), duplicate, enable / disable / hide, delete. The buttons sit in the detail header, the list
rows and the properties tab.

## Who can do what

`frontend/src/utils/entries/entryActions.ts` decides it, mirroring the backend:

| Action | Entries | Backend |
| --- | --- | --- |
| Run | automation, script, scene, `input_button` (`ACTION_DOMAINS.run`) | `POST /api/entries/:id/run` → `FlowRunsService` for automation and script, else `SERVICE_BY_ACTION` |
| On / off switch | automation, `input_boolean` (both directions needed; `canToggle`) | `/turn-on`, `/turn-off` (script: off = stop) |
| Value (0.18): set, count, start / pause / end a timer | `input_number`, `input_text`, `input_select`, `input_datetime`, `counter`, `timer` | `GET`, `POST /api/helpers/:id/value` ([helpers.md → Value](helpers.md#value)) |
| Favorite, note | every entry (overlay) | `PATCH /api/entries/:id/extras` (`entry-extras.ts`) |
| Name, icon, area, labels, aliases, hidden, disabled | registry entries | `PATCH /api/entries/:id` (only the changed fields) |
| Entity ID | registry entries | `GET /api/entries/:id/references`, `POST /api/entries/:id/rename` |
| Duplicate | automations and scripts in `automations.yaml` / `scripts.yaml`, scenes in `scenes.yaml` (0.16.3), storage and group helpers | `POST /api/entries/:id/duplicate` |
| Delete | automations and scripts in those files, storage helpers | `DELETE /api/flows/:id`, `DELETE /api/helpers/:id` |

Disabled entries have no state and cannot act (`supportsAction`). The header shows "deaktiviert" and an
"Aktivieren" button instead.

**Enabling an automation or script sets it up** (0.17.3, Fund 112). HA sets an enabled flow up only when
it reloads; before, it stayed "unavailable" until the user reloaded in HA. Now the backend asks HA to
reload right after the registry write (`backend/src/editor/flow-set-up.ts`: `automation.reload` with the
`id` of the one automation, `script.reload` for a script) and waits until HA hands out the config. The
toast says it, in the pattern of the entity toast "Aktiviert. Home Assistant lädt die Integration neu …":
"Aktiviert. Home Assistant hat die Automation dafür neu geladen." / "… hat dafür seine Skripte neu
geladen."; when HA refused the one automation and all were reloaded (`flowSetUp: "doneAll"`), it says
the scripts' sentence for automations: "Aktiviert. Home Assistant hat dafür seine Automationen neu
geladen." (after several: "Dabei hat Home Assistant alle Automationen neu geladen."); when HA did not
load it (`flowSetUp: "pending"`), an error toast says to reload in HA
(`composables/actions/enabledToast.ts`). No hint before the click and no "Läuft gerade": measured, no reload
ends a run of another flow. Every way that enables goes through one of two routes, both set up:

| Way | Route |
| --- | --- |
| "Aktivieren" in the detail header, the switch "Aktiviert" under "Eigenschaften" | `PATCH /api/entries/:id` (`EntriesService.update`) |
| "Entitäten" view: the switch in the details, "Aktivieren" in the context menu | `PATCH /api/entities/:id` (`EntitiesService.update`) |
| "Entitäten" view: several ticked, "Mehr …" → "Aktiviert" | `POST /api/entities/bulk` (one result each; the toast adds one sentence). All registry writes first, then one set-up for all (`FlowSetUp.afterEnabledMany`, `entities/entity-enabling.ts` `withFlowSetUps`): `script.reload` once, each automation by its `id`, one wait of 5 s in total. Those HA has not loaded are named in the error toast: "Aktiviert, aber von Home Assistant noch nicht geladen: „A“, „B“, „C“ und 2 weitere. Lade in Home Assistant die Automationen und Skripte neu." (`utils/entries/listedNames.ts`) |
| "Zurückholen" from "Kürzlich gelöscht" | does not enable: a flow deleted while disabled comes back disabled |

## Where what lives

| What | File |
| --- | --- |
| Frontend actions with toasts, confirmations, undo | `frontend/src/composables/actions/useEntryActions.ts` |
| Dialogs (delete with users, disable with users, entity ID) | `frontend/src/components/entries/EntryDialogs.vue` (mounted by `layout/StudioDialogs.vue`), `components/entries/RenameEntityDialog.vue` |
| Entity ID field with suggestion (`slugifyName` like HA) | `components/entries/detail/EntityIdField.vue`, `utils/entities/entityId.ts` |
| Enabled / hidden / aliases (rows of `SettingsRow`, the same for plain entities in `EntityVisibilityForm.vue`) | `components/entries/detail/EntryVisibilityForm.vue`, `VisibilityAliases.vue`, `stores/entryAliasesStore.ts` |
| Inline name input (list row, title, folders, areas) | `components/common/InlineNameInput.vue`. Enter or blur saves, Esc cancels |
| The name of an entry typed in its list row or the title | `components/entries/EntryNameInput.vue` (one field for both places) over `InlineNameInput`; `useEntryActions.renameInPlace`, `studio.renaming` (`draft`, `isSaving`), `studio.keepRename` |
| Entries, update, extras, actions | `backend/src/entries/entries.service.ts`, `entries.controller.ts`, `entry-extras.ts` |
| "Ausführen" of an automation or script: begun, refused or failed (0.17.2) | `backend/src/entries/runs/` (`flow-runs.service.ts`, `run-refusal.ts` pure) |
| Entity ID rename | `backend/src/rename/rename.service.ts` (the rename and what it writes), `rename/entity-references.ts` (where the ID stands, what of it HomeAce can write, what a blueprint file names itself), `rename/flow-reference-writer.ts` (the one way a flow is written); `core/entityIdRefs.ts` (pure: `countEntityId`, `replaceEntityId`, the one rule for HA's saved flows and for unsaved edits); dialog `RenameEntityDialog.vue` with `RenameReferences.vue` (what stands under "Verweise") and `RenameReferenceList.vue` (its rows); frontend action `composables/actions/useRenameId.ts`, a rename whose request failed `useFailedRenames.ts` |
| Duplicate | `backend/src/duplicate/duplicate.service.ts` |

## Behavior

- **Which entry is meant (0.18, Fund 132):** an entity ID can be handed on in HA while the page is asleep or a dialog is
  open. So every action sends HA's own ID of the entry along (`services/registryIds.ts`), and the backend refuses with
  `409 ENTRY_HANDED_ON_…` when the entity ID is another entry's by now: "Diese Entity-ID gehört in Home Assistant
  inzwischen einem anderen Eintrag. Nichts gelöscht." The own ID is the one from when the dialog, name field, label
  picker or "Rückgängig" was made, never the list's at the click: the list may show the other entry by then. One entry:
  the `Entry` the dialog holds (`refOf`); ticked rows: `composables/actions/useMeantIds.ts`. What only stands for a row
  (a tick, a drag, the open context menu) needs no ID kept beside it: it follows its entry with every fresh list
  (`composables/studio/useHeldRows.ts`, [list.md](../ui/list.md)), so there the list's ID at the click is the right one;
  the label picker of the ticked rows counts as that (`isTicked`, Fund 139), the one of a context menu's row does not.
  Of several rows only the ones handed on are left out, and the summary toast names the reason. The page had missed the
  rename then, so after a refusal (409) it reads both lists again (`services/otherEntryWatch.ts`, heard in
  `useLiveUpdates`); a request for several plain entities answers 200 and reads only the list of entities again. A new action sends
  `sameEntryHeader(ref)` (several plain entities: `idsOfMany`) and its route gets `@HandedOn` in the backend.
  Not covered: YAML without `id` has no ID of HA's own, so there the list decides which entry it is; and trying out a
  scene sets devices, not the entry.
- **Labels for ticked rows (0.18):** one entry HA refuses never stops the rest; "Für 1 von 2 gespeichert." and why.
- **Run (0.17.2):** "„…“ ausgeführt" comes as soon as HA has begun the run, also when it goes on for
  hours. Refused because it runs already and its mode takes no other one: "„…“ läuft schon und wurde
  nicht noch einmal gestartet." (`ENTRY_ALREADY_RUNNING`), shown like every answer of the backend that
  says no. HA started nothing because it could not load the automation or its variables fail: "„…“ wurde
  nicht gestartet. Der Grund steht im Protokoll von Home Assistant." (`ENTRY_NOT_STARTED`). The battery message's "Ausführen" goes the same way. Right after the connection to HA dropped it
  says the same at once (0.17.3; before: "antwortet nicht rechtzeitig" after 15 s). How it knows:
  [api.md](../api.md#post-apientriesentityidrun--turn-on--turn-off). Click case 119.
- **Entity ID: who still names the old ID is said by name (0.17.3, Session 154):** after "Entity-ID
  ändern" the toast says the new ID and the places really rewritten; every entry that still names the
  old ID follows in an error toast by name (three at most, then "und 2 weitere"), one sentence per
  reason (`utils/entries/renameToasts.ts`, the backend's `skipped[].reason`): Home Assistant refused
  the change there, Home Assistant was gone on the way, the ID stands in a blueprint file (with the
  blueprint's name), or HomeAce does not write it / "Verweise" was unticked ("„Szene Abend“ nennt
  noch die alte ID; bitte selbst anpassen"). Before, it was a bare count ("Ein Eintrag nennt noch die
  alte ID"), and the old ID is in no list any more by then. The dialog says the same before the
  click, row by row: a flow whose blueprint file names the ID reads "eine Stelle in der Blueprint
  „Movie night“: bitte dort selbst anpassen" and is not counted among the places to rename.
  These toasts stay 12 s, like one with a button (`toasts.show({ …, isLong })`): the names stand
  nowhere else afterwards. Each entry is said, also two with the same name; several blueprints read
  "Sie steht in den Blueprints „X“, „Y“" (`renameId.skippedBlueprintWhere`); the sentences show no
  number, so their form is picked as one or several only (`oneOrSeveral`: Russian would take the form
  of 1 for 21). A group helper HomeAce could not write because Home Assistant was gone stands under
  "war nicht mehr erreichbar", not under "abgelehnt" (counter-review of Session 154, Fund 4). Up to
  five toasts can still stand at once (the result and one per reason).
- **Entity ID: four things the dialog says (0.17.3, owner 23.12.):** (1) The disabled flows HomeAce
  could not read stand in **one line** below the rows ("Nicht gelesen: „A“, „B“. …", the hint of
  every list of users, `UnreadFlowsHint`; a read that failed gets its own sentence through
  `isFailed`), not as a row each; they are not counted among the places to rename, and with nothing
  else to list the line stands below "Kein Ablauf … benutzt diese ID.". (2) **"ID ändern" while
  "Wird gesucht …" stands there** is dimmed and says why, in the pattern of every blocked button
  (`useBlockedReason`, [../ui/layout.md](../ui/layout.md#consistency)): "Die Verweise werden noch
  gesucht." as its tooltip and, on a click, next to it (`MissingNote`); the reason goes when the
  references are there. Nothing is renamed before the dialog could say who names the ID. (3) **The
  request fails after HA renamed** (HA renames first, the references follow): unsaved edits are not
  dropped any more. The list is read again; when it has the new ID, the edits go along, the new ID
  opens and an error toast says "Entity-ID ist jetzt „{id}“. Nicht alle Verweise ließen sich
  anpassen, bitte prüfen." (12 s). A new ID the backend refused before it asked HA is no such case
  (nothing is kept), and a new try keeps the earlier failed ones as second guesses. The three
  outcomes and how they are told apart:
  [../ui/detail.md](../ui/detail.md#when-the-open-entry-is-gone-0170). (4) **The search for the
  references fails:** the dialog says "Die Suche nach den Verweisen ist gescheitert. Beim Ändern
  sucht HomeAce Studio noch einmal und passt sie mit an." instead of "Kein Ablauf … benutzt diese
  ID." (nobody knows). The button is free, nothing can be ticked, and the rename is sent with the
  references (the backend searches itself; when that fails too, nothing is renamed). Unsaved edits
  that name the ID are still listed with their box, the page knows them itself.
- **Rename in place keeps what was typed (0.17.3, Session 146 point 2):** the field in the list row or
  the title stays while the name is saved, with the typed name and not editable, and closes when HA took
  it. When HA refused or was away it is still open with that name ("Flur Licht abends" typed, HA away for
  a moment: before, the field was closed and the old name stood there again): Enter saves it again, Esc
  discards it as always. The same in both places (`EntryNameInput`). A field opened on another entry in
  the meantime is left alone.
- **Rename (name):** saved in HA with "Rückgängig" in the toast (`toastStore.show(text, tone, undo)`).
  Since 0.17.3 (Fund 104, owner 21.12.: "an allen Stellen") the name goes everywhere it stands: HA's
  display name and the entry's own config (`alias`, a scene's or stored helper's `name`; see
  [api.md](../api.md#patch-apientriesentityid)), so HA's editor, its list of actions and copies say the
  same. The entity ID stays ("Entity-ID ändern" changes it). Where HA does not let HomeAce change the
  file (a flow outside automations.yaml / scripts.yaml), the name field in "Eigenschaften" says so
  before saving (`detail.nameStaysInFile`); a flow read-only for a large unquoted number keeps it too
  and the field gives that reason (`detail.nameStaysInFileNumber`); a scene or helper from YAML says the
  same sentence without the reason of a flow (`detail.nameStaysInYaml`, with the name HA loaded from the
  file; nothing where HA loaded none; Session 152, question 6). The name the file keeps is one function
  for the hint and the toast (`keptName`). All come from one decision in the
  backend (`GET /api/entries/:id/name-in-file`, `entries/names/name-in-file.ts`, read from the file, also
  for a flow disabled in HA; `composables/useNameInFile.ts`). **"Angleichen"** (0.17.3, question 4): where
  the file still says an older name than the one the user gave the entry in HA's registry (renamed
  before 0.17.3; without a registry name nothing is offered, the card's condition), the field shows "In der Datei steht noch
  „…“. · Angleichen" (`NameInFileLine.vue`, the pattern of `EntityIdField`'s suggestion); a click writes
  the entry's name into the file (`POST /api/entries/align-names`, the writing of a rename; the state
  before stays a version of its own) and reads again. Nothing where HomeAce may not write the file.
  The line belongs to the entry shown: on another entry `useNameInFile` forgets what it read at once
  (the place of the line stays empty until the answer, so nothing jumps twice; only the answer to the
  last question counts), and a click the server answers with `same` or `changed` says "Nicht
  angeglichen: …", never "angeglichen" (Session 151 Fund 2). Unsaved edits of the flow stay
  and go on from the new alias (`useEntryDrafts.followName`). Renamed in the title or the list (no field
  to show a hint before), the toast says it instead (0.17.3, question 5): „Umbenannt. In der YAML-Datei
  bleibt „…“." (`toast.renamedKeepsFile`, `composables/actions/useRenameToast.ts`, the same decision,
  asked before the rename, for every kind: a scene or helper from YAML (a package, configuration.yaml)
  keeps its name there too, and the toast names the one HA loaded from the file, Session 147 question 3;
  unreadable or no name known = the old toast; the page is
  busy from the first moment and gives the two questions up after 2 s, `ASK_MAX_MS`, then renames with
  the old toast, so a hanging HA never holds a rename up without a sign). **Läuft
  gerade** (0.17.3, question 6): writing the file makes HA reload the flow, which ends a run in progress.
  The name field says so before saving („Läuft gerade: Umbenennen bricht den Durchlauf ab“, or
  „… Angleichen …“ while the file differs; `useRunningNote` with `asksWhenWanted`, shown by
  `NameInFileLine`), the check-up card on each row, and the toast after a rename in the title or the list
  („Umbenannt. Der laufende Durchlauf wurde abgebrochen.“, `toast.renamedRunStopped`, asked before the
  rename). Always a hint, never a lock; nothing when the file is not written (kept, or it already says the
  name). A block that calls a script directly (`action: script.<key>`)
  shows the script's name now, not HA's alias from the catalog (`genericBlock`; `lookups.entityNames`
  also knows a script by its key and every entry by the list's name).
- **Entity ID while a flow runs (0.17.3, Fund 114):** a flow among the places that is rewritten and in a
  run right now says „Läuft gerade: Umbenennen bricht den Durchlauf ab“ on its row, before the click and
  only while "… mit umbenennen" is ticked (`RenameReferenceList`, `isRewriting`, `useRunningRows`). Flows
  HomeAce does not rewrite, scenes and groups get no line.
- **Entity ID:** the dialog lists every reference first (flows with a count, members of scenes and
  groups). The registry rename moves history and statistics along. Favorite, note and ignored findings move
  to the new ID, and editable flows are rewritten when "Verweise" is ticked. Matching is on whole IDs only
  (`light.terrace` never hits `light.terrace_paths`), and service names are left out. Places that cannot
  be rewritten are reported back, also a flow whose write did not work (the toast names how many still
  say the old ID). A flow that names itself is listed too and gets the new ID in its own config, saved
  and in its own unsaved edits (0.17.3, Session 149: `RenameService.references` no longer leaves the own
  flow out, `renameIdIn` in `utils/drafts.ts` no longer the own draft; both replace by the one rule in
  `core/entityIdRefs.ts`). **What the rule hits:** the whole ID in every text value (fields, lists,
  targets, templates, also a message), never part of a longer name (`light.terrace_paths`,
  `xlight.terrace`) and never a service name (`action:` / `service:`). Since 0.17.3 (Session 154, H4)
  also a key that is the whole ID (`scene.apply` with `entities: { light.terrace: … }`; the order of
  keys stays, and a key stays on the old ID when the object has the new one already) and
  `states.light.terrace` in a template when a dot or no part of a name follows
  (`states.light.terrace_2` and `my.states.light.terrace` stay). Both were left on the old ID without a
  word before; they count like every other place. Flows disabled in HA are listed and rewritten like the others (0.17.3, Fund 111; how a
  flow is written: [api.md](../api.md#entity-id-get-apientriesentityidreferences--post-apientriesentityidrename)). Unsaved edits of the entry (flow, settings, scene, group, blueprint
  values) go along to the new ID and stay unsaved; nothing is saved in HA (0.17.3, Fund 106, see
  [flow-editor.md](flow-editor.md#drafts-and-saving)). With "Verweise" the new ID also goes into other
  entries' unsaved edits (0.17.3, Frage 3): flows, blueprint values and group members (members to show
  again too), by the same rule as the backend (`core/entityIdRefs.ts`), in `base` as well, so HA's
  rewritten flow is no "change in HA" and a save writes the new ID. Scenes, helper and template settings
  stay, as the backend leaves them in HA; the entry's own config is left out like on the backend. The
  dialog names those edits per entry before the click ("2 Stellen in ungespeicherten Änderungen",
  `useEntryDrafts.idCounts`); when only unsaved edits name the ID, the box reads "In ungespeicherten
  Änderungen mit umbenennen". Without "Verweise" they stay as they are.
- **Duplicate:** flows: `FlowsService.create` with the original as template, then folder, labels and area.
  The copy's name is "<name> (Kopie)"; control characters of an old HA name become one space each run
  (core `plainNameOf`, 0.18.0), so the backend's name rule never refuses a copy.
  An automation copy is **switched off**. Scenes: `SceneCreateService.create` with the original's config
  (a fresh object: only `icon`, `entities`, `metadata`, new id and name), then folder, labels and area; a
  scene switches only when activated, so nothing is switched off. Helpers: `HelpersService.copy`. Every
  copy then gets the original's labels and area and **no name of its own** (`placeLikeOriginal`), so it
  is named by its config, "… (Kopie)" (Fund 38, see Pitfalls). The copy opens with its name in inline
  rename. With unsaved edits it asks first (0.17.3): „Abbrechen · Ohne Änderungen · Mit Änderungen“; with
  them they lie on the copy as unsaved work, never saved with it (see
  [flow-editor.md](flow-editor.md#drafts-and-saving)). Frontend: `useDuplicateEntry.ts`, `DuplicateDialog.vue`.
  A duplicate loads the list of entries **once**, for the original: every load asks HA for the whole
  entity registry and every state. The copy is written through `EntriesService.placeCopy` and
  `switchOffCopy`, which load no list: `placeCopy` asks for the copy's registry entry only,
  `switchOffCopy` asks nothing and just calls `automation.turn_off`. Do not use `update` or
  `runAction` here, they load the list before (and `update` after) every write.
- **Disable:** asks first and lists who still uses the entry (dependencies).
- **Delete:** removes the flow from its file or the helper from HA, then its extras and its category if
  that became empty and HomeAce owns it. The details close (the switch of a "Schalter als …" opens), see
  [../ui/detail.md](../ui/detail.md#when-the-open-entry-is-gone-0170).

## Pitfalls

- `ACTION_DOMAINS` (frontend `constants/entries.ts`) and `SERVICE_BY_ACTION` with `RUN_KINDS` (backend)
  must stay in step.
- **HA remembers deleted entities by key.** Deleting a script, a scene or a stored helper keeps its registry
  settings in HA (30 days for YAML and stored entities): name, icon, area, labels, folder, voice aliases,
  hidden, disabled, entity ID. The next entity with the same domain, platform and unique ID gets them
  back (`async_get_or_create`, checked in HA's source for 2025.8 and today). A script's key and a stored
  helper's id come from the name (`scriptKeyFor`, HA's own id for helpers), so "X (Kopie)" has the same
  key every time; automations and scenes take the time as id and never meet an old one. Renaming in
  HomeAce wrote only the registry name before 0.17.3, not the `alias`, so the remembered name won over the copy's alias:
  a copy of a renamed copy could show the name of an earlier, deleted copy (Fund 38, since scripts could
  be copied). A copy now clears the name; the other remembered settings and new entries ("+ Neu", from a
  blueprint) still take them. The demo remembers the name only (`fake-ha/data.ts`, `deletedNames`).
