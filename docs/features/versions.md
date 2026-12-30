# Versions ("Git light")

Earlier versions of automations, scripts and scenes: compare them with today, keep the good ones under a
name, bring one back, and get deleted entries back from the trash. HA has none of this (it overwrites on
every save and deletes for good), so HomeAce Studio keeps the versions itself. The endpoints are in
[../api.md](../api.md#versions-git-light-apiversions); the tab sits in the detail column ([../ui/detail.md](../ui/detail.md)).

## Model

- **One gzipped file per entry** in `<config>/versions/` (the add-on's own config folder, part of HA
  backups), not in the overlay. The key is HA's fixed storage id (automation and scene config `id`,
  script object id), found through the entity registry, so renaming the entity ID keeps the history.
  Model: `backend/src/versions/versions.model.ts`; rules: `version-history.ts` (pure functions, tested).
- **Sources** (`VERSION_SOURCE`): `base` (first seen), `homeace` (saved here, with the HA user; also
  HomeAce's own writes outside the editor: flows rewritten by an entity ID rename, "Die letzten 20
  merken", the battery notification keeping up; each calls `recordSaved` after writing),
  `outside` (HA reported a reload and the stored config differs), `offline` (changed while HomeAce was
  off, found by the compare on start; `since` = the last compare), `restore` (brought back; `fromTrash`
  when the whole entry came back). `ai` is reserved.
- **Open version:** saves in HomeAce within 10 minutes (`OPEN_VERSION_MS`) join one version; any other
  source closes it.
- **Grace of an own save** (`versions/own-save-grace.ts`, the one place for it): for 15 s after an
  own save a reload that shows what HomeAce wrote never counts as outside. Once HomeAce read back
  what HA stores after the write (`recordSaved`, bringing a version back, bringing an entry back
  from the trash: `keepSaved`), only that config is skipped: someone changes the brightness of
  "Flur Licht" in HA's editor 5 s after the save in HomeAce, and that is a version `outside`, which
  closes the open version, so the next save in HomeAce never takes it in as its own (0.18, Session
  218 Fund 4, Session 247 Fund 2). While a write is still going on, or when nothing was read back
  (`writeAsOwn` until the caller's `recordSaved`, a read-back that failed), every reload is skipped
  as before. A compare that read HA before an own write started drops what it read when a version
  holds that config already (`mark`, `dropsRead`): that is the state the write replaced, and as the
  newest version it would stand after the save as `outside` until the next compare added the saved
  state once more (Fund 5). A read no version holds stays as `outside`, even in that odd order: not
  every writer keeps the state before ("Werte ändern" of a blueprint automation, the battery
  notification), and one version too many beats a lost one (Session 247 Fund 1).
  Only a write starts that grace: one HA refuses (a number it would round, a config it does not
  take) ends it again, unless another write started a newer one meanwhile, and keeping the version
  before a write is no save (`keepCurrent`), so a refused write never hides a change from outside
  that follows (0.17.3, Session 217, probe `5-writers`). Writes in several steps run under the grace
  from the first step on (`writeAsOwn`): moving onto a blueprint saves three times
  (`editor/blueprint-rebuild.ts`), and a compare in between would keep a step as `outside`
  (Session 218 Fund 2).
- **The version before a write the user did not edit:** where HomeAce writes an entry on its own (the
  name of a rename, "Angleichen", "Alle angleichen"; moving a flow onto a blueprint version; "Die
  letzten 20 merken" in the run history, `TracesService.keepRuns`; the new entity ID of "Verweise
  anpassen", `rename/flow-reference-writer.ts`, inside the flow's write lock and only when its file
  names the ID, 0.17.3 Session 154), it first keeps the current state as a closed version
  (`keepVersionBefore`, `versions/version-before.ts`), so the write stands beside it instead of
  joining the open version: the way back is the version before, also right after a save in HomeAce
  (0.17.3, Session 151 Fund 1). Nothing is added when the newest version already holds that state; a
  state no compare has seen yet (HA's editor a moment before) becomes `outside` there, as before
  bringing back, and never joins (and replaces) the open version. `keepVersionBefore` answers
  whether the state is kept as a closed version now (`keepCurrent` says whether the versions hold
  it, a failing `closeOpen` counts as not kept).
  **A write nobody waits for does not happen without it** (Session 152, question 4): "Angleichen"
  and "Alle angleichen" answer `noVersion` and write nothing („Nicht angeglichen: Die Version davor ließ
  sich nicht sichern“). HA being away or too slow at that moment is not such a failed version: with
  `whenHaAway: "throw"` both pass it on (`isHaAway` in `ha/ha-away.ts`), so the row says that Home Assistant
  was not reachable and "Alle angleichen" stops there instead of trying the next row. A rename goes on, the user typed that name just now, and so does "Die letzten 20 merken", a click the
  user made for exactly this; there a failure only costs the version (a warning in the log). Tests
  `entries/names/name-in-file-version.spec.ts`, `traces/traces-version-before.spec.ts`.
- **Bringing back** first keeps what HA has now (`keepLatest`, as `outside` when it differs from the
  newest version), so a change no compare has seen yet (within those 15 s, or a reload still settling)
  is never overwritten without a version.
- **Compare:** one entry that fails (an unreadable history file, an HA error) is logged and skipped; the
  others, the trash sweep and `lastSeen` still happen. An unreadable file in the trash only hides itself.
- **Limits:** 20 versions without a name per entry (`MAX_UNNAMED_VERSIONS`), the oldest drops out; up
  to 10 named ones (`MAX_NAMED_VERSIONS`) that do not count against the 20. Names are plain text: control
  and direction characters are removed, at most 40 characters (`cleanVersionName`).
  The add-on has no size limit. Only the demo keeps all histories within
  `DEMO_LIMITS.versionsJsonLength` (`MemoryVersionsRepository.fitSize`): trash histories go first, then
  the oldest versions without a name, then named ones (the newest stays). The demo app says so once, as a fixed sentence
  (`versions.demoStorage`, only with `isDemoAddon` of `surroundingsStore`): below the storage rule of the tab
  "Versionen", in its guide and in "Gut zu wissen" → "Versionen und Papierkorb". No warning while
  saving, on purpose (owner 10.12.). The local demo (`HOMEACE_DEMO` without the demo app) does not show it.
- **Renames:** entity IDs renamed in HomeAce Studio are logged (`EntityRename`, at most 500); bringing a
  version back replaces old IDs by their current ones and the answer lists them.
- **Never through the AI access (MCP).** Versions hold whole configs of the home.

## Taking the name away

A named version that becomes normal again drops out at once when 20 newer versions without a name exist
(`wouldDropWhenUnnamed`, same rule in `frontend/src/utils/versions/naming.ts`). The UI asks first
("Nicht mehr merken und löschen"); the backend refuses it without `confirmDrop: true`
(`409 VERSION_WOULD_DROP`), so a stale tab or a second device cannot delete it by accident.

## Hidden values

A scene's version may hold the value of a password helper. The answers carry it sealed
(`shown-versions.service.ts`, [helpers.md](helpers.md#password-helpers)); the kept version is untouched, and
bringing it back needs only its ID. Two versions with different values both read "verdeckt" and still count as
changed (`VersionLine.hiddenState`). A text helper HA no longer knows reads "verdeckt, Helfer nicht mehr
bekannt" (`goneHelpers`). What someone typed into an automation or script shows as it is.

## Trash ("Kürzlich gelöscht")

- Deleting in HomeAce Studio keeps the last config first (`prepareDelete`, then `markDeleted` with
  `where: "homeace"`). **No backup, no deletion** (owner 2026-11-29): when `prepareDelete` cannot keep it
  (no version place, a write error, a broken file) it throws `503 TRASH_NOT_KEPT` and the flow or scene is
  not deleted; the message says nothing changed and that it can still be deleted directly in HA.
  `markDeleted` after the deletion still never throws: the backup exists then, and the compare on start
  marks the entry later. An entry deleted outside is noticed by the compare on start, after a reload or after HA's
  `entity_registry_updated` with `action: "remove"` (deleting in HA sends no reload; until 0.15.1 such an
  entry only showed up at the next reload), but
  only when HA really has no config any more (missing from the registry for a moment while HA starts does
  not count): `where: "outside"`. The open pages are told then (`LiveService.notify`, 0.18), once per compare.
- Kept 30 days (`TRASH_DAYS`) with all versions, then removed by the compare (`sweepTrash`).
- Bringing it back saves the last config with its old id, waits for HA to register it
  (`waitForEntityId`) and adds a `restore` version with `fromTrash`. HA may give it a new entity ID; the
  toast then names old and new in a second line under its sentence, also under the one of Fund 80
  („Home Assistant hat eine neue ID vergeben: … (vorher …).“; owner 22.12.2026, C5: a new ID can
  break references, so it is never left out). The toast's `detail` (`stores/toastStore.ts`) is that
  line; such a toast stays 6.5 s like one with "Rückgängig" (to check on a real HA: whether HA keeps
  the old ID).
- Both ways back (a version, the trash) ask `VersionRestoreGuard` first (0.17.3, Fund 80): a module can
  register a check there that answers why a config would not run as it is (`RestoreRefusal`). The
  blueprints module does, for an automation whose old value a trigger of its blueprint cannot read
  ([blueprints.md](blueprints.md), "Bringing an old config back"). "Version zurückholen" writes
  nothing then (the automation runs on with what it has now). The trash brings one with a helper
  value back anyway (owner 21.12.2026: otherwise nobody gets at it again, and after 30 days it is
  gone) and answers `still`; the toast says at once what to enter ("Zurückgeholt. „Heizung Bad“
  startet erst, wenn du für „Grenze“ einen festen Wert einträgst.", `useTrashRestoredText`), the
  check-up and the band name it, "Wert eintragen" makes it run again. A run setting HA does not take
  (`mode`, `max` …) stays in the trash with the 422 (`RestoreRefusal.isRefusedByHa`, `forTrash`):
  HA refuses to save such an automation itself (400 on 2026.12.3), so bringing it back would only
  fail with HA's English.
- A card of its own in the check-up, "Kürzlich gelöscht" (`components/checkup/CheckupTrash.vue`, see
  [checkup.md](checkup.md#overview-of-cards)).

## UI

| What | Where |
| --- | --- |
| Tab "Versionen": list, open version with "jetzt abschließen", filter "Nur gemerkte" | `components/versions/VersionsView.vue`, `VersionRow.vue` |
| Card "So funktionieren Versionen" on top; "Verstanden" folds it to one line (per device, `PREFERENCES.versionsGuideRead`); "Mehr dazu" opens the topic in "Gut zu wissen" | `VersionsGuide.vue` |
| Compare dialog, fixed size (owner rule); title "Version von heute 07:30", button "Version von … zurückholen …" | `VersionCompareDialog.vue` |
| The frame it shares with the blueprint compare dialog: size, head with close, bar "Nebeneinander / Nur Änderungen" with the count, scrolling body, footer; Escape and the scroll lock. The dialogs fill the slots `above` (picker, sides), the body and `foot` | `VersionDialogFrame.vue` |
| Row "Links: ‹ … › Rechts: jetzt": three versions in time order (old left, new right), the window slides with the chosen one; phones show two | `VersionPicker.vue`, `quickVersions` in `utils/versions/naming.ts` |
| Head above both columns: the chosen version with its name control ("Merken", or the name with a pen), right "Jetzt"; in "Mit Vorgänger" the control sits right; the drop question across the whole width | `VersionCompareHead.vue`, `VersionNameControl.vue` |
| Rows side by side or "Nur Änderungen"; sections in their flow colours (`--flow-when/-if/-then`); a blueprint flow shows its blueprint and one row per input (by key) under "Allgemein" (`linesOfBlueprint`) | `VersionCompareRows.vue`, lines from `composables/versions/useVersionLines.ts` and `utils/versions/compareLines.ts` |
| Note under a save: which version it went into, minutes left | `VersionSaveNote.vue` |

The store holds the versions of one entry. A save that ends after another entry was opened loads the saved
one's (`noteSaved`); a shown `VersionsView` then reads its own again.

Rules from the owner that shaped it:

- **Older left, "Jetzt" right**, never swapped; the picker and arrows follow the same time direction.
- **One word:** everything kept is a "Version"; "Stand" only for what is in HA now ("der jetzige Stand").
- **"Merken" sits at the version it is about**, not in the footer.
- **Before "Zurückholen bestätigen"** the dialog says what the click does beyond bringing back
  (`VersionRestoreNotes.vue`): the state of now stays a version, and while the automation or script runs
  „Läuft gerade: Zurückholen bricht den Durchlauf ab“ (0.17.3, Fund 114; HA reloads the flow). The line
  keeps its place for flows, so the dialog does not move when it comes; a hint, never a lock.
- **The dialog never changes size** when switching views, naming or asking.

## Tests

`backend/src/versions/*.spec.ts` (history rules, service with fake HA, trash, file repository),
`frontend/src/utils/versions/__tests__/` (compare lines, naming and picker window).

## To check on a real HA

Reload events for scenes too; the config comes back unchanged (no phantom changes); a restored or
re-created entry keeps its entity ID.
