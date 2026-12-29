# Detail column

The right column. It shows the entry opened in the [list](list.md): a fixed header, an optional check-up
banner, tabs, and a fixed save footer. Only the middle scrolls. A plain entity opens its own, smaller
detail ([Entity detail](#entity-detail)).

## Where what lives

| What | File |
| --- | --- |
| The open tabs above the details (0.18) | `components/layout/detailTabs/`, see [detail-tabs](../features/detail-tabs.md) |
| Nothing open: an empty tab, or the empty details | `components/entries/detail/EntryDetailEmpty.vue` |
| Column frame, which tab body shows, save footer slot | `components/entries/detail/EntryDetail.vue` |
| The tab "Wert" of a helper ([helpers → Value](../features/helpers.md#value)) | `components/helpers/value/HelperValueView.vue` |
| Settings tab of a helper: which settings page its kind gets | `components/entries/detail/EntrySettingsTab.vue` |
| Every "← …" of the column: after a jump by link, from the check-up card, from a blueprint's "Benutzt von", back from a blueprint | `composables/studio/useDetailBack.ts`, the steps in `stores/detailTrailStore.ts`, kept per open tab in `stores/detailTabsStore.ts` |
| Tab bar with the count on the dependencies tab | `components/entries/detail/EntryDetailTabs.vue` |
| "In HA bearbeiten" at the right end of the tab bar | `components/entries/detail/EntryHaLink.vue`, pure parts in `utils/haPage.ts` |
| Which tabs an entry has, the active tab, the dependency count; a newly opened entry starts on its tab, shows no run on its flow and loads its dependencies; one of several open tabs comes back as it was left ([detail-tabs](../features/detail-tabs.md)) | `composables/useDetailTabs.ts`, tab keys in `DETAIL_TAB` (`constants/entries.ts`) |
| Flow tab: the flow, and a run from the history on its blocks | `components/entries/detail/EntryFlowTab.vue` |
| Properties tab: folder, identity, visibility, own note, status rows | `components/entries/detail/EntryProperties.vue` |
| Header: the symbol tile `HeadSymbol` (46 px, in the colour of the kind; the same tile in the head of an entity, grey, and of a blueprint, green), kind (and the "deaktiviert" mark) above the title, title (inline rename), the folder link `FolderLink` below it (own line, accent colour, frame and list symbol on hover and focus, the height never jumps; click: the list shows that folder, the entry stays open, its row comes into view; long paths keep their last two folders, "Ohne Ordner" leads to "Ohne Kategorie", the area view switches to folders, phones go to the list), rename / duplicate buttons, on/off or "Aktivieren", run, favorite, delete, back (phone); the chip "Aus Blueprint: X · Version 2, es gibt Version 3" below the folder link (`EntryBlueprintLink`, 0.17.3: 26 px high, in the blueprint colour `--kind-blueprint` on `--kind-blueprint-soft`, the frame in that colour on hover and focus so nothing jumps; a narrow column cuts the name with "…" first, down to a few letters, then "es gibt Version 3", the version stays and nothing leaves the chip; the tooltip says the whole line; click: the blueprint with "← <entry>") with "Auf Version N umstellen …" beside it and the "Wert eintragen" sentence below (own blueprints, 0.17) | `components/entries/detail/EntryDetailHeader.vue`, `EntryBlueprintLink.vue`, `components/common/FolderLink.vue`, `HeadSymbol.vue` |
| Start tab of a newly opened entry | `utils/entries/detailTab.ts` (`startTab`) |
| The open entry or entity is gone (deleted here or in HA): details close, message, entity list reloads (0.17.0) | `composables/studio/useGoneEntries.ts`, marks in `stores/entriesStore.ts` (`removing`) |
| Check-up banner above the tabs | `components/checkup/CheckupBanner.vue` |
| Save footer ("Ungespeicherte Änderungen · Verwerfen · In HA speichern", or the status line of automatic saving) | `components/common/SaveFooter.vue` |
| Unsaved helper settings and scene edits per entry | `stores/draftsStore.ts` |
| A load of scene or helper settings, or of a blueprint flow's values, waits for a save of the same entry that runs, and asks again when one ended meanwhile (0.16.3, 0.17.1) | `stores/loadOrderStore.ts`, `composables/forms/useSettingsLoad.ts` (the one loader of these forms) |
| Entity detail: header, tabs, properties, its dialogs | `components/entities/EntityDetail.vue`, `EntityProperties.vue`, `EntityIdentityForm.vue`, `EntityVisibilityForm.vue`, `EntityDisplayForm.vue`, `EntityDialogs.vue`; the texts of its header in `composables/entities/useEntityHeadTexts.ts` |
| Entity data and actions | `stores/entityDetailStore.ts` (`GET /api/entities/:id/properties`), `stores/entityExtrasStore.ts` (favorites, notes), `composables/actions/useEntityActions.ts`, form state in `composables/useEntityForm.ts`, pure parts in `utils/entities/entityForm.ts`, `entityDisplay.ts` |

## Tabs per kind

| Kind | Tabs (first one is the default) | Tab content |
| --- | --- | --- |
| automation, script | Ablauf · Eigenschaften · Verlauf · Versionen · Abhängigkeiten | `FlowView` ([flow-editor](../features/flow-editor.md)), properties, `RunHistoryView` ([run-history](../features/run-history.md)), `VersionsView` ([versions](../features/versions.md)), `DependencyView` ([dependencies](../features/dependencies.md)) |
| helper | Einstellungen · Wert (number, text, selection, date/time, counter, timer) · Eigenschaften · Abhängigkeiten | `HelperSettingsView`, `HelperValueView` ([helpers](../features/helpers.md)) |
| scene | Zustände · Eigenschaften · Versionen · Abhängigkeiten | `SceneEditorView` ([scenes](../features/scenes.md)), `VersionsView` ([versions](../features/versions.md)) |

The tab the user picked last (`pickedTab`) stays when the next entry has it too, so clicking through the
list compares the same tab. Otherwise the entry starts on its first tab. The dependencies tab shows a
badge with uses + users.

## "In HA bearbeiten"

The way to HA's own editor, for everything HomeAce only shows (automations, scripts, scenes; HA has no
page for helpers). The address is `entry.haPage` ([api.md](../api.md)); `isHaPage` accepts nothing but
HA's own pages. Where HA can only show the entry, too (YAML without an id, packages), it reads "In HA
ansehen".

- It shows inside HA (`haWindow`) and in HomeAce's own container, there with HA's own address in front
  and always in a new tab ([docker-login.md](../features/docker-login.md#what-is-different-in-the-container)).
  In the local demo and in development HA's pages are not there. The
  demo app leaves it out too: its entries are invented ([setup.md](../setup.md#demo-app)). The way there
  lives in `composables/useHaPageLink.ts`, shared with "Echte App ansehen" of the demo app.
- **Browser:** a new tab, so unsaved edits stay. **HA's app, or HA installed like an app** (`isHaApp`): a
  new tab would open outside, in a browser that is not logged in. There HA's page takes the place of
  HomeAce (`goToHaPage`: `history.pushState` and `location-changed` in HA's window, as HA's own links
  do); with any unsaved work (`useUnsavedWork`, also a theme, a group, a blueprint, a card under
  "Eigenschaften") a dialog asks first. HA takes the frame away without `beforeunload`, so the
  browser's own question would not come.
- **Room:** the words shrink before the tabs do, below 640 px only the icon is left (container query).
- The dialog sits at the body: the tab bar is a container, and a fixed element inside would be held in it.

## Properties tab ("Eigenschaften")

Top to bottom; from 1100 px of content in two columns through `CardColumns` (1 to 3 left, the rest
right; [layout → Wide screens](layout.md#consistency)). The other tabs use the width too, a schedule's week included, except the flow and a
scene's states, which stay at 980 px (`entry-detail__body--work`):

1. `EntryEditForm` (form state in `composables/useEntryForm.ts`), the card "Identität" (`FormSection`,
   [layout → Edit fields](layout.md#consistency)): name, icon and labels, each on a full row. It sends only the fields
   the user changed since the form was filled (`EntryChanges`, `utils/entries/entryForm.ts`) →
   `PATCH /api/entries/:id`; ticked and unticked labels are applied to the labels the entry has now.
   Comparing with the entry as it is now instead would undo, on saving, a change made elsewhere while
   the form was open (a label set in HA, the entry dragged onto an area). Blanks around a name or icon count on
   neither side (`isSameTrimmed`, `utils/text.ts`): "Flur " from HA is no change and stays as it is when another
   field is saved. The icon is an `IconField` (preview, text,
   "Auswählen …" for the icon search, see [icons](../features/icons.md)). Labels show as chips of the given ones plus
   "+ Label", which opens the `LabelPicker` (search, tick, create, edit, delete). Ticking changes the
   draft; changes to a label itself act at once, see [labels](../features/labels.md). The area stays in
   the form values (never edited there, so never sent) because the card "Ort" saves it.
2. `EntityIdField`: entity ID with "Ändern …" and a suggestion when it no longer fits the name, see
   [entry-actions](../features/entry-actions.md).
3. `EntryPlaceForm`, the card "Ort" (0.17): folder (`PlaceFolderField`: `FolderPathField` with suggestions
   from every scope and the tree, "Aus dem Ordner nehmen" empties it) and area (with "+ Neuer Bereich …"),
   "Zurücksetzen"/"Speichern" like "Identität" (`composables/usePlaceForm.ts`: only what the user changed;
   an untouched field follows HA, e.g. a drag in the list; folder paths are compared cleaned on both sides, so a
   category HA keeps as "Haus / Terrasse" is no change, but picking "Haus/Terrasse" beside it is; "+ Neuer Bereich …" for both cards). Saving moves the entry (`move`, the same action
   as a drag) and sends the area (`PATCH /api/entries/:id`); dragging in the list and "Verschieben" from the
   context menu still move at once.
4. `EntryVisibilityForm`: enabled, hidden, aliases. Saved right away. Disabling asks first
   (`askDisable`, the dialog lists who still uses the entry). Aliases go to HA as a whole list
   (`stores/entryAliasesStore.ts`, Fund 143): a failed read never empties the known ones, only the answer to the last
   question counts, and HA is asked again after every save, also a refused one. Until HA has answered after a save, after
   a failed read, or when it takes longer than 0.4 s, adding and removing is locked with a reason; the minute asks again.
5. `NoteField`: own note (overlay).
6. Status rows: state, enabled, hidden, plus entity ID and domain with technical details on.

Entries outside the registry (YAML without `unique_id`) only get a hint, the note and the status.

## Entity detail

A click on a plain entity in the list opens `EntityDetail` instead of `EntryDetail` (`StudioDetail` asks
`data.selectedEntity` first). It has two tabs, Eigenschaften and Abhängigkeiten (the same `EntryDetailTabs`,
so the picked tab stays when clicking through), and no save footer: each part saves on its own.

- **Header:** "Entität · {kind}", the name, the folder link below it (`FolderLink` as in the entry's header, also "Ohne Ordner"; a click shows the folder in the list, turns the filter "Entitäten" on if needed and keeps the entity open), "Zustand: …" with the area (a disabled entity has no
  state), badges (deaktiviert, ausgeblendet), the star (favorite, kept in HomeAce Studio), back on phones.
  The entity ID stands in a line of its own under them with "Technische Details"; without them only when
  another active entity has the same full name, so it is clear which of the two is open (0.17.3, the same
  in the entry's header; [layout.md](layout.md#consistency) "Same name twice").
  No "In HA ansehen": `isHaPage` only accepts HA's editor pages of automations, scripts and scenes.
- **Properties, top to bottom:** `EntityIdentityForm` (the card "Identität", laid out like the entry's:
  name with the device's name in front, as HA shows it; icon; labels; "Zurücksetzen"/"Speichern");
  `EntityIdField`; `EntityPlaceForm` (the card "Ort": folder and area with "Wie das Gerät: …", saved
  together, as in the entry's); `EntityVisibilityForm` (enabled, hidden, aliases, saved at once; switching off asks
  first and lists who uses it; switching on is locked with the reason when the device or integration
  disabled it); a change in HA to a field being edited in one of the cards stands beside its buttons
  (`EntityFormButtons`, `save.remoteChanged`, 0.18); "Anzeige in Home Assistant" (`EntityDisplayForm` with `useEntityDisplayForm`: "Anzeigen als", unit, decimal places,
  only what HA offers, with a preview while the unit stays and a warning naming the flows when it
  changes); for a `switch` below it "Als Leuchte, Abdeckung … anzeigen …" (`SwitchAsSection`,
  [features/helpers.md](../features/helpers.md#schalter-als--switch_as_x)); `NoteField`; status rows. Without a registry entry only a hint, the note and the status.
- **Area rule (HA 2026.11):** an entity named like its device cannot own an area (`canOwnArea`, the same
  estimate as the backend's `hasOwnName`: an integration name that is just the device's does not count). The
  card "Ort" then shows the device's area locked (`LockedField`, also used by template settings an older
  HA does not let change: "Bathroom (vom Gerät Bathroom thermostat)") with "Bereich des
  Geräts ändern …" (`DeviceAreaDialog`, `POST /api/entities/:id/device-area`, lists which entities of
  the device follow), and the note points to a name of its own under "Identität". "Ort" goes by the name HA
  has, so the lock lifts once that name is saved. Taking the name away under "Identität" says beforehand that
  the own area goes (`entityFormChanges` still sends that).
- **Saving:** `useEntityForm` follows the pattern above (base values, only changed fields), and takes
  over HA's answer to its own save at once (`PATCH /api/entities/:id` returns the new properties), so a
  live update that arrives during the save cannot leave the form stale. A refused save keeps the input.
  `ENTRY_AREA_NEEDS_NAME_REST_SAVED` means the rest was saved: the detail reloads.
- **Dialogs** (`EntityDialogs` in StudioView) use `DialogFrame` with `isFixedHeight`: one height, the
  content scrolls above the buttons, so a choice inside never resizes the dialog.

## Save footer

The footer `<div id="entry-detail-footer">` always exists while an entry is open.

HA answers a save after a moment, and the next entry may be open by then. Every save line follows two rules (0.18):

- **"Speichert …" is per entry** (`composables/forms/useSavingIds.ts`): the save line of the next entry says nothing
  of a save of the one before, and the end of that save does not end its own.
- **A refusal is about the entry it was for** (`composables/forms/useSaveRefusal.ts`). Still open: the reason as an error
  toast, or for a change in HA the note in the save line (`save.remoteChanged`). Left meanwhile, for another entry or
  another tab of the same one (the form is closed, and its save line with it): an error toast that
  names it, "„Licht im Flur“ ist nicht gespeichert, deine Änderungen daran bleiben.", with the reason below it. A new
  form with a save line uses `tell`, never its own toast.

- **Flows:** `EntryDetail` renders the `SaveFooter` itself (`editorStore.isDirty`, note when HA changed
  meanwhile).
- **Helper settings and scenes:** the tab teleports its own `SaveFooter` in
  (`<Teleport defer to="#entry-detail-footer">`). `blockedBy` (a wrong value) and
  `isIncomplete` / `openLabels` (empty required fields) dim the button; see "Required fields" in
  `layout.md` → Rules.
- **Scenes with "Szenen automatisch speichern"** (Settings → Bearbeiten, off by default): the footer becomes a status
  line (`autoStatus`: "Speichert gleich von selbst …" → "✓ Automatisch gespeichert · 14:25") with
  "Alles rückgängig". It stays up between saves, so it slides in only once. No toast per save.

## Data per open entry

| Data | Loaded by |
| --- | --- |
| Flow (automation, script) | `useDisplayFlow` watch (StudioView) → `editorStore.loadFlow` |
| Dependencies | `useDetailTabs` watch → `dependenciesStore.load` (entity detail: its own watch) |
| Entity properties | `EntityDetail` watch → `entityDetailStore.load`; live updates → `refresh()`, only while the details are open (leaving them calls `close`) |
| Run history | `RunHistoryView` → `tracesStore.load`. The run shown on the flow is reset when the entry changes |
| Scene / helper settings | their tab components on mount and on entity change; a kept draft from `draftsStore` comes back on top |

Every store drops answers that arrive for an entry that is no longer open. All of them but the scene and helper settings
remember their last answers (0.18, [detail-cache](../features/detail-cache.md)): an entry opened again stands there at
once, HA is asked all the same, and saving waits for that answer. The line at the bottom (`EntryDetailFooter`,
`EarlierLine`) says when it is a state from before.

## When the open entry is gone (0.17.0)

`useGoneEntries` (StudioView) watches the entry list in sync. An entry that leaves it while open closes its
details, and the list stays where it was (on phones the detail layer closes). With
[open tabs](../features/detail-tabs.md#gone-and-renamed) (0.18) "close" means: its tab closes and the neighbour
shows, or the card it was opened from. Tabs in the background close the same way.

| Gone how | Details | Message |
| --- | --- | --- |
| Deleted here (detail header, right-click) | close | the existing "„…“ gelöscht" / "… Kürzlich gelöscht" |
| "Schalter als …" deleted here | the switch opens in its place (dummy V75) | "„…“ gelöscht" |
| New entity ID given in HA, or by another window of HomeAce (0.18) | the new ID opens, unsaved edits go along; a tab in the background goes on too, and after a reload a tab from before | info toast "„{name}“ hat in Home Assistant eine neue Entity-ID: „{id}“.", with edits also "Deine ungespeicherten Änderungen sind noch da." (`utils/entries/newIdText.ts`); several at once are one toast. Neither open nor edited: no word |
| Deleted in HA | close | info toast "„{name}“ gibt es in Home Assistant nicht mehr." |
| … with unsaved edits | close, edits dropped (nowhere left to save them) | "… Deine ungespeicherten Änderungen daran sind verworfen." (owner 11.12.) |
| New entity ID given here | the new ID opens (the rename action) | the rename toast |
| New entity ID given here, the request failed, but HA had renamed | the new ID opens, unsaved edits go along | error toast, 12 s: "Entity-ID ist jetzt „{id}“. Nicht alle Verweise ließen sich anpassen, bitte prüfen." (owner 23.12.) |
| Open plain entity gone in HA: the entity list reloads without it (while "Entitäten" is shown, quicker than its details), or its details hear `ENTITY_NOT_FOUND` (`entityDetailStore.goneId`) | close | the same info toast (owner 11.12.) |
| Gone in HA while open in a tab in the background (0.18) | its tab closes, the shown one stays | the info toast + "Sein Tab ist geschlossen." |
| Several gone in HA at once (0.18), one of them open or with unsaved edits | their tabs close | one toast (`utils/entries/goneText.ts`): "„A“, „B“ gibt es in Home Assistant nicht mehr.", then the sentence for lost edits and, when a tab in the background closed, "3 Tabs sind geschlossen." At most three names, the rest counted |

**A new entity ID given in HA** (0.18; owner 22.12.). HA's own ID in both lists (`registryId`, [api.md](../api.md)) tells
who has a new entity ID and who is gone (`utils/entries/listChanges.ts`), whether or not anybody heard of the rename:
also when the page was asleep, the connection was lost or HomeAce started after it. Before, the tab closed and the
unsaved edits were dropped. References are not touched: HA leaves them on the old ID, and so do the unsaved edits of
other entries. A plain entity whose details hear `ENTITY_NOT_FOUND` waits for the entity list to say which of the two
it is. So do details that hear of another entity under the open ID (`entityDetailStore.isTaken`, another
`registryId`): they keep showing theirs, with what is typed in them, until the list has moved them. While that list
cannot be read, nothing closes.

**An entity ID can be handed on** (Fund 132): `light.a` becomes `light.old`, `light.new` becomes `light.a`, and one
answer shows both. So nobody may compare entity IDs alone: the list still has `light.a`, but for another entry.
`useGoneEntries` is the one place that follows a list. Everything in it happens in one go: the edits and tabs of gone
entries go first, then all moves at the same time, then the selection. The same for a swap, a chain, and an ID a new
entry got. Only YAML without `id` has no ID of HA's own; there the entity ID tells, as before. Whoever still holds an
entity ID after waiting for HA asks `isHandedOn` (`useKnownEntries`) before touching edits or tabs under it.
What goes to HA says with HA's own ID who is meant ([entry-actions.md](../features/entry-actions.md#behavior)).

**One rename is followed once** (counter-review 286). "Entity-ID ändern" renames in HA first, and the references take
seconds: a live update shows the new ID long before the request ends, well or badly. The list has moved everything by
then, and moving it again would take the edits under the new ID for somebody else's and drop them. So
`useGoneEntries` notes what it followed (`noteFollowed`), and the end of the request leaves that alone. When the list
does not come after a rename that worked, the page writes the new ID into its own list (`entriesStore.showNewId`),
which is followed like HA's. Tests of this need entries with `registryId`: without it the lists follow nothing.

**Renamed while it saves:** HA's answer is about the entry, not about the ID the save was sent to. So a save holds
its entity ID (`holdId`, `utils/heldIds.ts`), and `useEntryDrafts.move` moves what is held, together with the edits
and the saves a load waits for (`loadOrderStore.move`): no dot is left on what is saved, and the answer never touches
the edits of an entry that has the old ID now.

**What is typed under "Eigenschaften"** and not saved stays with the entry, too: the forms ask `isSameThing`
(`utils/entries/listChanges.ts`), never whether the entity ID is the same. The details of a plain entity stay on the
page meanwhile (`entityDetailStore.follow`), or its forms would start empty.

HA restarting is no "gone" (0.18): entries and entities HA knows only as a state (YAML without `id`) are missing
until HA has loaded them, and an entity of the registry has no state until its integration is there (a lamp behind a
slow bridge). The backend keeps both in the lists as "nicht verfügbar" meanwhile
([architecture](../architecture.md), `RestartProofStates`), and an open entity's details say "kurz nicht
erreichbar" (`entities/entity-not-found.ts`) instead of closing. One really deleted from YAML goes when HA says
`homeassistant_started` or the connection is back: the lists are read again then. A HomeAce that started together
with HA never saw them: its answer carries `isHaStarting`, and the browser keeps the ones it knows the same way
(`withKept` in `utils/live/haList.ts`) and reads again by itself (`useListRetry`).

A gone entry that was not open says something only if it had unsaved edits. After every gone entry the
entity list (`lookupsStore`) reloads once: without it the entity stayed under "Entitäten" and opened as a
plain entity whose properties failed (the owner's find 11.12.), and a switch given back kept "ausgeblendet".

HomeAce's own removals are marked in `entriesStore` (`removing`, `OwnRemoval`): `deleteEntry` and the
entity-ID rename. A mark stays until the list shows the entry gone, because a list answer asked before the
delete can still arrive after it; a refused delete drops it. A plain entity has no list row: its mark holds
while the rename runs, and the rename opens the new ID right after.

An entry's mark is used up as soon as the list shows it gone. In a big home that is seconds before the
rename answers (a live update drops the old ID while HomeAce still rewrites the references), and the
entity list reloaded meanwhile closed the open details as "gone in HA" (click case 158 against 350
automations, 0.17.3, Session 154). So `useRenameId` keeps the old ID in `isRenamingId` until its request
is done, and `closeGonePlain` leaves such an entry alone.

**A rename whose request fails** (0.17.3; counter-reviews of Session 154, Fund 7, and Session 163,
Fund 3; owner 23.12.). The failure does not tell whether HA renamed: the answer may have got lost, the
page gave up after 60 s, or the backend failed after the registry had the new ID. Both marks have held
"gone" back meanwhile, and no watcher fires for the old ID again. So `useRenameId` keeps the try as
failed (`composables/actions/useFailedRenames.ts`: old and new ID, "Verweise" ticked or not), reads the
list that knows the entity again (still under the marks, quietly) and then lets `useGoneEntries` look
(`failedRename`, in sync). Only the lists decide, each on its own (`whatBecameOf`):

| The lists say | What happens |
| --- | --- |
| One has the new ID without the old one (and no list had the new ID before the request) | **Renamed.** As after a rename that worked: unsaved edits go along to the new ID and stay unsaved (`useEntryDrafts.move`), with "Verweise" other entries' unsaved edits name the new ID (the old one is in no entity any more), the new ID opens if the old one was open, the dialog closes. Error toast for 12 s: "Entity-ID ist jetzt „{id}“. Nicht alle Verweise ließen sich anpassen, bitte prüfen." (the words of the rename that worked, "Entity-ID ist jetzt {id}"; "Umbenannt in …" is the toast of a new *name*). Which references got the new ID is not known, the answer never came. |
| One still has the old ID | **Open.** Nothing happened, or the list is older than the rename. Nothing moves, the caller's error toast says what failed, the dialog stays. The rename stays kept: when a later reload shows the new ID without the old one, the row above happens then (the list watcher and the entity-list watcher both look); `isNews` and `closeGonePlain` leave such an ID alone until then. |
| Neither the old ID nor a new one tried is in a list | **Gone in HA** like any other: details close, "„…“ gibt es in Home Assistant nicht mehr.", unsaved edits dropped with the sentence for that. |

Before, the first row was treated like the third: the edits were dropped and the toast said "gibt es
in Home Assistant nicht mehr", though the entry lived on under its new ID. When the lists show
"renamed" at once, `renameId` does not throw: the caller's "Bitte noch einmal versuchen" would be
wrong (the error goes to the console). The new ID must not have been in a list before the request
(`wasTaken`): HA refuses such a rename, so an entry gone later is never taken for the other one.

Two things keep a wrong entry from being taken for the renamed one, and a renamed one from being
called gone (counter-review of Session 195):

- **A refusal is no failed try.** The backend refuses a new ID before it asks HA to rename
  (`ENTRY_ID_INVALID`, `ENTRY_ID_TAKEN`, `ENTRY_ID_CIRCLE`; `renameService.isRefusedBeforeRename`, by
  the name of the answer, not by its status: a 409 also comes from elsewhere). Nothing happened then:
  nothing is kept, the list is not read again. Before, such a try stayed "open", and when the entry
  was deleted later while another entity got that ID (one the lists had not shown: a registry entry
  without a state), the edits moved to the foreign entry. A 404 is **not** among them: the old ID may
  be gone because an earlier try worked. Whoever adds a refusal to `rename.service.ts` puts it before
  the registry change and its name into that list (the Jest test "has asked HA to change nothing"
  holds the three).
- **A new try does not forget the earlier ones.** The tries for one old ID are kept together, the
  newest last, until one works (`forgetFailedRename` after the answer) or the lists tell. HA may have
  done the first try: "gast" → "besuch" fails and the list cannot be read again; the user types
  "gaeste" and tries again, HA answers 404, the list now shows "besuch". The edits go to "besuch"
  (any new ID tried counts, the newest first), where before the app said "gibt es nicht mehr". While
  a new try has no answer yet the lists judge nothing for that ID (`renameAsked` /
  `renameAnswered`): the new ID showing up then is that try at work, and its answer says so.

A plain entity needs both ways: once the entity list drops it, `StudioDetail` unmounts `EntityDetail`,
which drops the answer of its own reload, so `ENTITY_NOT_FOUND` alone never arrives (lab 11.12.). The
entity-list watcher is batched (not sync): a reload sets enabled and disabled entities one after the other,
and a disabled one only moves between them.

## Pitfalls

- **Unsaved edits are kept per entry:** flows in `editorStore`, helper settings and scenes in
  `draftsStore`. The tabs are unmounted on switching (`v-else-if`), so their components write every edit
  into the store (deep `watch`) and take a kept draft back when they load. `useUnsavedWork`
  merges their `unsavedIds` for the dot in the list and the `beforeunload` prompt. A new editor tab needs the same,
  or its edits are lost silently. Saving goes through `sendDraft` (`utils/drafts.ts`), so what is edited
  while it runs stays ([flow-editor.md](../features/flow-editor.md#drafts-and-saving)). A scene preview is
  restored on leaving.
- Form components take over a new `entry` object from live updates only while the user is not editing
  (`useEntryForm` compares with the values the form was filled from, its `base`), and save only what the
  user changed against that base. Whether it is still the same entry tells
  `isSameThing`. New forms should follow the same pattern, and call `useUnsavedForm`, so closing the page and
  logging out ask while something typed is not saved.
- **Taking an entry away needs a mark:** a new way to delete an entry, or to change its entity ID, runs
  through `entriesStore.removing`. Without it, `useGoneEntries` reports the change as made in HA, and a
  rename loses the open details (the watcher runs before the code after `await load()`).
- A new tab needs: a key in `DETAIL_TAB`, the `tabs` list per kind in `useDetailTabs`, a `detail.tabs.<key>` text in every locale,
  and a body `v-else-if`.
