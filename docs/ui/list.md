# List column

The middle column. It shows the entries of the selected [navigation](navigation.md) node, grouped by
folder, with search, scope tabs, a "Neu" menu and bulk actions. A click opens the entry in the
[detail](detail.md). Since 0.18 that is the active one of the
[open tabs](../features/detail-tabs.md), and a row can be dragged onto them.

## Where what lives

| What | File |
| --- | --- |
| Column: folder groups with their rows, the floating bar for ticked rows | `components/entries/list/EntryList.vue` |
| Head: title with breadcrumb, "Neu" menu, search, filter bar | `components/entries/list/EntryListHead.vue` |
| Selection bar of ticked entries (move, area, labels, take out, all, none) | `components/entries/list/EntryBulkBar.vue` |
| Plain entities of a group, in pages of 150 | `components/entries/list/ListGroupEntities.vue` |
| Head of a folder group: open or closed, name, count | `components/entries/list/ListGroupHead.vue` |
| Groups (open, toggled, paged) · title and group labels · ticking with shift ranges and its toasts · arrow keys · room for the floating bar | `composables/entryList/useListGroups.ts`, `composables/entryList/useListTitle.ts`, `composables/entryList/useListTicking.ts`, `composables/entryList/useListArrowKeys.ts`, `composables/entryList/useDockRoom.ts` |
| Filter bar (combinable: Strg/⌘+Klick, right-click menu, long press on touch; accent border while not "Alle") | `components/entries/list/ListScopeTabs.vue`, rules in `utils/entries/listScopes.ts`, `isListNarrowed` in `utils/entries/emptyList.ts` |
| What an empty list says (what the filters hide, "Alle zeigen") | `components/entries/list/EntryListEmpty.vue`, `emptyListReason` in `utils/entries/emptyList.ts` |
| One plain entity (light, sensor …): click opens its details, drag source, checkbox, marks (deaktiviert, hidden, star) | `components/entries/list/EntityListRow.vue` (name and signs: `EntityListRowName.vue`) |
| Selection bar of ticked entities (move, area, label, more, take out) and its dialogs | `components/entries/list/EntityBulkBar.vue`, `composables/actions/useEntityBulkMove.ts`, `composables/actions/useEntityBulkActions.ts` (`applyTo`, chunks of 200), `components/entities/EntityBulkAreaDialog.vue`, `EntityBulkMoreDialog.vue`, `components/labels/EntityBulkLabelPicker.vue` |
| Filter row under the tabs: "Suchergebnisse für „…“ · Suche löschen", "12 deaktiviert · ausblenden", with an open group "4 passen nicht in die Gruppe · ausblenden" | `EntryListHead.vue`, `studio.isHidingDisabled` (`PREFERENCES.hideDisabledEntities`, scope `user`: follows the user to other devices like `hideGroupMisfits`), `useOpenGroup` (`setHidingMisfits`) |
| Which plain entities a view shows, groups of entries + entities | `utils/entities/entityList.ts` (`filterListEntities`, `groupListItems`) |
| One row: checkbox, icon, name (inline rename), star, battery mark, blueprint mark (tooltip "Aus Blueprint: X · Version N"), unsaved dot, quick actions, drag source | `components/entries/list/EntryListRow.vue` (name and marks: `EntryListRowName.vue`; rename, copy, ⋮ and switch, run or state at the right end: `EntryListRowActions.vue`) |
| Check-up instead of the list (node "Check-up") | `components/checkup/CheckupList.vue` |
| Blueprints instead of the list (node "Blueprints"); the symbol of a row in the blueprint colour (0.17.3), red when HA cannot load it | `components/blueprints/BlueprintList.vue` |
| What can go into a blueprint's marked ingredient (filling in, changing values) | `components/blueprints/BlueprintFillList.vue` |
| Filter, search, counts, grouping, which groups start open | `utils/entries/entryFilter.ts` |
| The filtered entries and the scope counts ("7/11" while a filter hides some) | `composables/studio/useStudioData.ts` (`visibleEntries`, `scopeCounts`, `scopeTotals`) |
| Which quick actions a row offers | `utils/entries/entryActions.ts` (`supportsAction`, `canToggle`, `canDuplicate`) |
| Area view notes per row ("über Bewegungsmelder · auch in Garten") | `utils/areas/areaNotes.ts`, `areaView` in StudioList |

## Filtering

`filterEntries({ entries, filter: { scopes, category, search, areaIdsOf } })` applies, in this order:

1. **Filters** (`studio.scopes`): `all`, single kinds and `entities`, combinable. A plain click chooses
   only that filter; Strg+Klick (Mac ⌘+Klick, because Ctrl+click is the right-click there), the
   right-click menu or a long press on touch add or remove one (`toggleScope`). "Alle" and single kinds
   exclude each other; "Alle" means all **entries**, plain entities only show with their own filter, so
   "Alle" stays usable in a big HA. The choice is kept on this device (`PREFERENCES.listScopes`, scope `device`).
2. **Tree selection** (`isInCategory`, see the selection table in [navigation.md](navigation.md)).
3. **Search** (`matchesSearch`): name or entity ID, case-insensitive. The search is simpler than the
   entity picker's (no umlaut folding).

The numbers on the filters come from the same filter without the scopes (`scopeCounts`, `entities` from
`filterListEntities`). The tree counts ignore the search.

**One rule for the "Entitäten" count (0.16.3, owner 10.12.).** When a switch in the filter row hides some
entities (disabled ones, or what cannot join the open group), the tab says "shown/all", e.g. "7/11", with the
tooltip "7 von 11 gezeigt · 4 ausgeblendet" (`scopeTotals`, only tabs where something is hidden). When nothing is
hidden it says only "11". Before, hidden disabled entities left the count and hidden misfits did not, and
"33 Entitäten · 3 deaktiviert" turned into "30 Entitäten · 3 deaktiviert", which read like 27 active ones.

**Filter row under the tabs** (Dummy 83, variant B): one quiet line between the tabs and the list, each part only
when it applies: first "Suchergebnisse für „…“ · Suche löschen" while the search field holds something (owner: he
often forgot a search; no hit count there, the tab has it; the button empties the field, the folder stays), then
"N deaktiviert [switch] ausblenden" while the view has disabled entities, and "N passen nicht in die Gruppe [switch]
ausblenden" while a group is open and the "Entitäten" tab has such entities. Nothing narrows the list, no row. The
search part has the form of the blueprint fill list's "Gefiltert: … · Überall zeigen" (0.17). It wraps in a narrow
list. The head above it has no count line any more.

While "Alle" is not among the chosen filters, the list hides entries: the active filters get a fine
accent border (`list-scope-tabs--narrowed`, `isListNarrowed`), so an empty list is no surprise.

## Empty list

`EntryListEmpty` asks `emptyListReason` (from the scope counts) why nothing shows:

- **filtered:** the chosen filters hide entries of other kinds (`all` minus the chosen kinds) or plain
  entities (while "Entitäten" is not chosen). It names what is missing ("Keine Szenen in
  „Arbeitszimmer“", while searching "Nichts gefunden für „…“") and what the filters hide ("Der Filter
  „Szenen“ blendet 35 andere Einträge aus"), with "Alle zeigen" (`selectScope("all")`). Hidden entries come first, because
  "Alle zeigen" brings back entries, not entities; only when no entry is hidden it names the entities,
  with "Entitäten zeigen" (`toggleScope("entities")`). Until 0.14.1 such a folder said
  "Noch leer", and users thought their entries were gone.
- **emptyFolder:** a real folder with nothing in it under any filter: "Noch leer …" with how to fill it.
- **noHits** (0.16.3, owner: "ich habe oft vergessen, dass ich per Suche gefiltert habe"): a search without
  hits here and no filter hiding any. "Nichts gefunden für „…“ in „Arbeitszimmer“." (without "in …" in "Alle
  Einträge") with "Suche löschen" (empties the field, the folder or area stays) and, only when the same search
  with the same filters finds N > 0 in "Alle Einträge", "Überall suchen (N)" (selects "Alle Einträge", the
  search stays). N comes from `everywhereCounts` (useStudioData, the tab counts without the place, null in
  "Alle Einträge" or without a search) through `everywhereSearch` (utils/entries/emptyList.ts). When the
  chosen filters find nothing there but others do (0.16.4, owner's test: "Arbeitszimmer", "kr", 3 entities
  elsewhere, and only "Suche löschen"), the same button names what it brings: "Überall suchen: 3 Entitäten",
  "… 1 anderer Eintrag", "… 2 andere Einträge und 3 Entitäten" (`list.filtered.everywhere`, joined with
  `Intl.ListFormat`). Its click also widens the filters like "Alle zeigen" and "Entitäten zeigen"
  (`toggleScope` to "all" and/or "entities", `studio.setScopes`). **Rule:** the number in the button is
  exactly what the list shows after the click; hits of other kinds and entities together widen to both. No
  "×" in the search field, on purpose.
  While a filter hides hits, **filtered** wins and keeps its own text and button.
- **nothing:** everything else (an empty special node): "Hier ist nichts."

The kinds in the first sentence come from `list.filtered.kinds`, with their own forms per language
(French "de scènes", Russian genitive plural), joined with `Intl.ListFormat` ("Szenen oder Skripte").

## Plain entities

With the filter "Entitäten" chosen, HA's plain entities (from `GET /api/entities`, minus the entries) join
the list:

- A folder shows the entities sorted into it, after its entries (`groupListItems`); entities without a
  folder belong to "Ohne Kategorie". In the area view, an area shows the entities HA puts there (own area
  or the device's). The check-up never shows entities. Favorite entities (kept in HomeAce Studio,
  `entityExtrasStore`) show under "Favoriten" with the filter "Entitäten", per folder after the
  entries like everywhere else (`isEntityInCategory` with `favoriteIds`).
- Disabled entities come along (`GET /api/entities?withDisabled=true`, `lookups.disabledEntities`):
  dimmed, with the badge "deaktiviert", no state. They drag like any row (0.17.0, Fund 8): folders and
  "Ohne Kategorie" take them (ticked ones all), while flows, scenes and groups step back in grey with
  `flow.drop.why.disabled` ("Deaktiviert: kommt in keinen Ablauf, keine Szene und keine Gruppe …";
  `entityFit` and `sceneMisfit` say `disabled` first, `useGroupMemberDrop` too). The fill tiles of a
  blueprint never see them: the list column shows the fill list, which has only enabled entities.
  The filter row under the tabs counts them
  ("12 deaktiviert") and its switch "ausblenden" hides them, kept per device.
  Hidden entities show an eye-off mark, favorites a star.
- Search covers name, entity ID, device and area.
- **Same name twice (0.17.3):** the second line of an entity row is "Gerät · Bereich", with "Technische
  Details" its entity ID. Two active entities with the same full name show the ID there without the
  setting, both of them (two "Thermostat Mitte Temperatur" of one device); a third with a name of its
  own keeps "Gerät · Bereich". A disabled twin does not count. `ListGroupEntities` asks
  `lookupsStore.doubleNameIds` per row (`isDoubleName`), the set is computed once for all entities;
  an entry row asks it itself. Guard: click case 174.
- A group shows 150 entities at first, then "Weitere … anzeigen" (`ENTITY_PAGE`), so a big HA stays fast. When the open entity is among the hidden ones (e.g. after the folder link in its header), the button names it: "… (darunter „Name“)" (`hiddenOpenName` in `useListGroups`).
- A row is a `div role="button"`, not a `button`: browsers (Firefox at all) do not start a drag from a
  button. Its drag allows `copyMove` (onto a folder it moves, into a flow it will copy); a browser
  silently refuses a drop whose effect the drag did not allow.
- Clicking a row (or Enter/Space) opens the entity's details (`studio.selectedEntityId` holds the entity ID,
  `useStudioData.selectedEntity` resolves it when no entry has that ID); see [detail.md](detail.md#entity-detail).
  Since 0.16 (part B) this replaced the old click menu.
- Right click, long press, "⋮" or Shift+F10 open the context menu ([layout.md](layout.md#context-menu)):
  where it can go in the open flow (sections, branches, or why not), then what it does there; folder
  (`MoveEntriesDialog` with a title of its own), area, labels, favorite, hide, enable/disable, entity ID.
  Entry rows have the same menu with their own actions. Dragging into flows and scenes: [../features/flow-editor.md](../features/flow-editor.md),
  [../features/scenes.md](../features/scenes.md).
- Entities and entries without a registry entry (YAML without `unique_id`) cannot have a folder or an own
  area; they say so, also as the grey refusal of a folder or an area while they are dragged. Tabs, flows,
  scenes, groups and fill tiles take them as they take any row.

## Groups

- `groupByCategory` makes one group per category path, sorted by path. Uncategorized entries come last.
- Inside a real folder, group headers show the path relative to it ("Direkt in Haus", "Terrasse › Licht").
- `isGroupOpenByDefault`: inside a folder, only its own entries start open, so subfolders read as an
  overview. "All" starts collapsed as well. Favorites and "Ohne Kategorie" start open. The group of the open
  entry starts open, and so does a list with only one group.
- Groups opened or closed by hand (`toggledGroups`) reset when another node is selected.
- **While searching** (0.17-Fund 9, `useListGroups`): a search opens every group, so no result is hidden;
  each one can be closed and opened again (`searchToggled`, apart from `toggledGroups`). A new search text
  opens all again; once the search is cleared, the groups are as they were before it. The arrow keys and
  ticking follow the open groups (`openEntries`, `openEntities`). Tests:
  `composables/entryList/__tests__/useListGroups.spec.ts`.

## Rows and selection

- **Air between rows (0.17.3):** entry and entity rows have 2 px between them (`margin-top: 2px`, 1 px less padding above and below), so ticked rows do not touch; the total height of a row stays.

- **Ticking:** the checkbox ticks one row, shift-click ticks a range from the last clicked row (taking the
  clicked row's new state, so it can untick a range too). Once no tick of that kind is left (bar closed,
  moved, deleted, unticked one by one, the other kind ticked), the start is forgotten: shift-click then
  ticks only that row. "Alle" ticks the visible rows. Only registry
  entries can be ticked (`isInRegistry`); every row can be dragged (0.18). The bulk bar offers move, set area, "Label" and take
  out of the folder. "Label" opens the `LabelPicker` next to the bar; a tick acts at once on all ticked
  entries (see [labels](../features/labels.md)).
- **Ticking by clicking the row (0.18):** like in a file explorer. Strg+click (Mac ⌘+click) ticks or
  unticks, Shift+click ticks the range; neither opens the row, so the open entry and the tabs stay. A
  plain click opens as before and leaves the ticks. Entry and entity rows, also with Enter/Space. It is a
  second grip for the checkbox, the same way (`check` with `checkBlocked`, then `useListTicking`): a row
  that cannot be ticked says why in its second line and does not open. The rule is `utils/entries/rowClick.ts`
  (`isTickClick`; `keepTextUnmarked` keeps Shift+click from marking text). The row's buttons and the rename
  field behave as without a key; a double click with a key does not rename.
- **Ticking entities:** plain entities have a checkbox too (its click never opens the row's menu), with
  shift-click ranges and "Alle auswählen" over the shown rows. Their own bar (`EntityBulkBar`) offers
  "Verschieben nach …" (the folder dialog), "Bereich" (one area for all; entities named like their device
  cannot own one in HA since 2026.11, the dialog lists them and offers to set their device's area instead),
  "Label" (the same `LabelPicker` at the bar as for entries, with partial ticks), "Weitere …" (icon,
  favorite, hidden, enabled, "Anzeigen als" only when all have the same kind and class, note; "Nicht ändern"
  by default) and "Aus Ordner nehmen". The backend takes 200 at a time (`POST /api/entities/bulk`), the app
  sends bigger selections in chunks and toasts one sum, with the first reason when some failed. Entries and entities are ticked
  separately (`studio.checkedIds` / `checkedEntityIds`): ticking one kind clears the other, with a
  toast that says so, so the bar always fits what is ticked.
- **A tick belongs to its entry, not to the entity ID (0.18, Fund 135):** with every fresh list the ticks follow HA's
  own ID (`useHeldRows`, called by `useGoneEntries` for all rows, not only the open ones; pure `followedIds` in `utils/entries/selection.ts`). A renamed row stays ticked under its new entity ID, one that
  is gone loses its tick, and whoever got the old ID is not ticked. Before, a refused action read the lists again and the
  second click hit the other entry. A row being dragged and an open context menu follow the same way: the drop and
  the picked line hit the row they began at; gone meanwhile, the drag flies back and the menu closes. The menu of several ticked rows is built again only when one of them changed, and closes when one is left: that one's menu has other lines in the same places (Fund 141). The first row of a shift-click range is kept the same way (`useListTicking`).
- **Selection bars float** at the bottom of the list column (`.entry-list__dock`), over the rows, and
  the list gets room at its end. Before, the bar above the filters pushed the list down on the first
  tick, so the next box moved away under the pointer. The same room is the list's
  `scroll-padding-bottom`, so a row that arrow keys or Tab scroll to stays above the bar. The room
  is the bar's measured height (`--dock-room`), because the bar wraps to more lines in some languages
  and in a narrow list (measured 26.11.: 86 px in English, 122 px in the other four languages).
  Dragging a ticked entity onto a folder takes all ticked ones along (`dropEntity` in StudioNav),
  like ticked entries.
- **Label chips:** with "Labels in der Liste zeigen" on (per user, off by default), each row shows its
  labels as small chips without icon (`EntryListRow`, prop `isLabelsVisible`).
- **Inline rename:** double-click on the name, the pencil, or F2. `studio.renaming = { entityId, place:
  "list" | "title" }` says where the input is. The field stays while the name is saved (not editable,
  `isSaving`) and after a failed save, with the typed name (`draft`); see
  [entry-actions.md](../features/entry-actions.md).
- **Quick actions:** on/off switch (`canToggle`), run (`supportsAction(run)`), duplicate (automations,
  scripts, storage helpers).
- **Unsaved dot:** `unsavedIds` of `useUnsavedWork`, the entries with flow drafts (`editorStore`) plus helper
  and scene drafts (`draftsStore`).
- **Subtitle:** kind and area. A helper also names which one with the words HomeAce has
  (`helper.types.*`, a group helper `group.kinds.*`): "Helfer · Zahl · Terrasse"; helpers of other
  integrations stay "Helfer" (`utils/entries/helperType.ts`). Too long: the line ends in "…", the row
  keeps its height. Technical details show the entity ID instead; so does a name that another active
  entity has too, also with technical details off (0.17.3, `lookupsStore.doubleNameIds`, see
  [layout.md](layout.md#consistency) "Same name twice"). In the area view, the area note
  replaces the area. The detail header and the check-up keep the plain kind.

## "Neu" menu

Automation, script, helper, group, "Aus Blueprint …", then "new folder", or "new subfolder" while a
real folder is selected. StudioList `onCreate` opens `NewFlowDialog` (automation, script) or
`NewHelperDialog`. A new entry is created in the current folder and opened (`@created` →
`selectEntry`). "Aus Blueprint …" (0.17, owner 08.12.: no button of its own) opens the blueprints as
a menu at the "Neu" button, the same step as in a folder's context menu (`useFromBlueprint`, opened in
`StudioView`); a pick fills it in with the current folder in the card "Ort", outside a real folder
without one, like "Verwenden". See [../features/blueprints.md](../features/blueprints.md).

## Blueprints node and "Passt zu: …"

While `studio.category === CATEGORY_FILTER.blueprints`, the column shows `BlueprintList`. Its head
has "Blueprint holen"; it opens `BlueprintImport` in the detail column, and no row counts as open
meanwhile (leaving the node or opening a row drops the unsaved import). While a
blueprint is filled in, or a thing, a choice or a helper value of a finished blueprint flow is
marked, it shows `BlueprintFillList` in place of everything else: what fits where the navigation
points, what belongs to no room below, what does not fit on request. A value that takes a helper
lists helpers of its kind (value helpers first, with what they hold); the navigation then counts
only what fits. A YAML field (an input without a field of its own) shows its code editor here, as in
the dummy; a place for own steps says that its steps are edited in the flow. A long list (more than
12) has foldable heads in the order of the navigation's view, from the automation's own place outwards (0.17.1, Fund 53); a line under the search names the
filter the navigation sets, with "Überall zeigen", or under "Alle" points to the navigation
(0.17-Fund 7). With nothing marked while filling in, it lists the blueprint's ingredients under "Zutaten"
(`FillIngredientList`, 0.17-Fund 41; a click also brings the tile into view). With a folder set the filling starts on "Alle". A usable row of `BlueprintList` drags onto a folder of the navigation to fill it in
there (0.17-Fund 4). Its rows look like the rows of the normal list (`ThingFace`, 0.17.1, Fund 52). See
[../features/blueprints.md](../features/blueprints.md).

## Check-up node

While `studio.category === CATEGORY_FILTER.checkup`, the column shows `CheckupList`: findings grouped by
kind, with ignore and restore. It reloads on mount. See [../features/checkup.md](../features/checkup.md).

## Pitfalls

- The search field is a `v-model` on `studio.search`; the filters go through `studio.selectScope` /
  `studio.toggleListScope`. Don't keep a copy in the component.
- Arrow-key navigation is a `window` listener in `useListArrowKeys` (EntryList). It skips dialogs and every key that
  already belongs to someone (`isArrowKeyTaken` in `utils/keyboard.ts`: fields, the code editor, menus and lists to pick
  from, a key a handler already used; Fund 108; a horizontal control like the segmented control leaves it `↑`/`↓`,
  0.17.3). New keyboard-driven UI has to do the same
  ([layout → Keyboard](layout.md#keyboard)).
- Drag sources show the closed hand through a class set on `pointerdown` and cleared on
  `pointerup`, `dragstart` and `dragend` (see `EntityListRow`), never through `:active`: Chromium
  keeps `:active` after a drag that is cancelled or dropped back on the row, so the closed hand stays.
