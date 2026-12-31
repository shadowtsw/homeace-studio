# Page layout

The app is one page with three columns: **Navigation** (left), **List** (middle) and **Detail** (right).
The code calls them `nav`, `list` and `detail`. Each column has its own page:
[navigation.md](navigation.md), [list.md](list.md), [detail.md](detail.md).

**Names users see:** Navigation · Liste · **Details** (en Navigation · List · Details, fr Navigation ·
Liste · Détails, es Navegación · Lista · Detalles, ru Навигация · Список · Подробности). The topic
"Was ist was" in "Gut zu wissen" shows them in a sketch, so users name the columns the same way when
they help each other. Use exactly these words in every user text (app, README, DOCS.md, posts).

## Where what lives

| What | File |
| --- | --- |
| The page: grid, the state the columns share (drawer, detail layer, color dialog, label picker), the overlays | `views/StudioView.vue` |
| Wiring of each column: folders or areas with drops and order · list with area view and "Neu" · detail with its actions | `components/layout/StudioNav.vue`, `StudioList.vue`, `StudioDetail.vue` |
| Loading at the start and after entry changes · picking (drawer closes, detail opens) · F2 and `beforeunload` · the flow the detail shows | `composables/studio/useStudioLoading.ts`, `composables/studio/useStudioSelection.ts`, `composables/studio/useStudioWindowEvents.ts`, `composables/flow/useDisplayFlow.ts` |
| Everything the page derives (tree, filtered entries, counts, area nav, open entry) | `composables/studio/useStudioData.ts` |
| What the user is looking at: tree selection, scope tab, search, open entry, ticked rows, inline rename | `stores/studioStore.ts` |
| Settings the user changes on purpose (scope `user`): technical details, language, scene auto-save | `stores/settingsStore.ts` |
| Theme (scope `user`), brightness (scope `device`), own themes | `stores/themeStore.ts`, `stores/ownThemesStore.ts` ([features/themes.md](../features/themes.md)) |
| How the columns look on this device (scope `device`): pane widths, nav mode, detail folded | `stores/layoutStore.ts` |
| Every kept preference with its storage key and scope; read and written only through `usePreference` | `constants/preferences.ts`, `composables/usePreference.ts` (all in localStorage for now, `homeace.*`) |
| Top bar (connection status, live dot, language menu, gear, What's new) | `components/layout/AppTopBar.vue`, `LanguageMenu.vue`, `WhatsNewMenu.vue` |
| Settings window (tabs or list → page, one file per section, scope symbol per setting, history steps) | `components/settings/SettingsWindow.vue`, `SettingsTabBar.vue`, `SettingsSectionList.vue`, `SettingsRow.vue`, `Settings*Tab.vue`, `SettingsTopicText.vue`, `stores/settingsWindowStore.ts`, `utils/settingsPlace.ts`, `constants/settings.ts` |
| Splitters between the columns | `components/layout/PaneSplitter.vue`, limits in `constants/layout.ts` |
| Every dialog and the toasts of the page (the context menu and the label pickers for ticked rows sit in StudioView) | `components/layout/StudioDialogs.vue` with its topic parts `components/areas/AreaDialogs.vue`, `components/entries/EntryDialogs.vue`, `components/layout/CreateDialogs.vue` (folder, helper, automation/script); `components/common/ToastHost.vue` |
| Actions with toasts and error texts | `composables/actions/useCategoryActions/` (move, rename, order, sort by area), `useCreateActions.ts` (folders, helpers, flows), `useEntryActions.ts` (entry actions), `useAreaActions.ts` |

## Grid and splitters

- `.studio-view__panes` is a CSS grid `nav | splitter | list | splitter | detail`. The splitters have zero
  width and a wider, invisible grab area.
- The widths are CSS variables `--w-nav` and `--w-list` from `layout.paneWidths`. `min()` keeps at least
  380 px for the detail, whatever width the list was dragged to.
- `PaneSplitter` supports dragging, arrow keys (`SPLITTER_KEYBOARD_STEP` 16 px) and double-click to reset
  (`layout.resetPaneWidth`). `PANE_WIDTH_LIMITS`: nav 200–440, list 300–700 px.
- **Folding the detail:** the round button on the list splitter (`components/layout/DetailFoldButton.vue`)
  sets `layout.isDetailFolded` (scope `device`). The detail and its splitter hide, the list takes the
  width, and a 38 px strip at the right (`--fold-rail`, `components/layout/DetailFoldRail.vue`) names
  what is open: the entry with its icon, in the check-up without an open entry the card, else
  "Details". A click on the strip unfolds. Opening an entry or a card unfolds the detail again
  (`showDetail` in `useStudioSelection`), unless the user chose "Details beim Öffnen eines Eintrags:
  Eingeklappt lassen" (`settings.isKeepingDetailsFolded`, scope `user`, Einstellungen → Allgemein);
  then only the strip changes. Phones ignore folding: below 820 px the detail is always the full-screen
  layer and the strip is hidden (StudioView CSS), so a fold kept from a wider window never hides it.

## Responsive states

| Width | Navigation | Detail |
| --- | --- | --- |
| > 1180 px | column | column |
| ≤ 1180 px | drawer (`isNavOpen`, scrim closes it; the ☰ button in the list opens it) | column |
| ≤ 820 px | drawer | full-screen layer sliding in (`isDetailOpen`, "back" in the header closes it) |

`isNavOpen` and `isDetailOpen` only matter on narrow screens. CSS decides whether they have any effect.
Choosing a tree node always sets `isNavOpen = false`, and opening an entry always sets `isDetailOpen = true`.

## Data flow of the page

1. `onMounted`: `entriesStore.load()`, `foldersStore.load()`, `lookups.load()` (areas, labels),
   `ai.loadPlans()`.
2. Whenever more than a state may have changed (`entriesStore.changeCount`: moves, renames, live updates), the
   cleanup proposals, check-up, dependencies, run history, entry areas, batteries and blueprints reload quietly (the
   `watch` in `useStudioLoading`, called at the end of StudioView). After a mere switch far less does, see
   [../features/live-updates.md](../features/live-updates.md#rules).
3. Opening an automation or script loads its flow (`editorStore.loadFlow`). Other kinds clear it. The
   block catalog is loaded per UI language.
4. Live updates: see [../features/live-updates.md](../features/live-updates.md).

## Top bar and "What's new"

- `AppTopBar`: connection status (`loading` / `connected` / `failed` from `entriesStore`), live dot
  (`isLive`), entry count, the language menu (`LanguageMenu`, "DE ▾", the only quick setting) and the
  gear, which opens the settings window (see below).
- `TopStrips`: the strips across the page under the top bar (row 2 of `StudioView`): HA could not be
  read ("Erneut versuchen", error colour), and in HomeAce's own container
  ([docker-login](../features/docker-login.md)), all in the warning colour: started without a login on
  `HOMEACE_NO_LOGIN_UNSAFE` (stays, no button), HA older than HomeAce needs (stays, no button), and another user logged in while this tab has unsaved
  work ("Neu anmelden", "Verwerfen und neu laden").
- `WhatsNewMenu`: after an update, a gift with a dot next to the gear and a popover with the highlights.
  "Zeigen" leads to the feature (`utils/flash.ts` lets it light up): `show` in an item is `settings`
  ("Über HomeAce"), `general` and `appearance` (the pages "Allgemein" and "Aussehen"), `helpers`, `scenes` or `entities`. Only "OK" confirms.
  `constants/whatsNew.ts` holds the highlights per release in every language. `utils/whatsNew/whatsNew.ts` has the
  logic (unseen releases, test builds without a version show the newest). `stores/whatsNewStore` keeps
  the confirmed version (`PREFERENCES.seenVersion`, scope `user`). `utils/whatsNew/earlierVisit.ts` tells a fresh install from an
  earlier user. It is captured in `main.ts` before any store writes its defaults.

## Settings window

- The gear opens `SettingsWindow` (mounted in `StudioDialogs`) in a fixed size (880 × 660, full
  screen on phones); the content scrolls. Sections in `SETTINGS_TABS` (`constants/settings.ts`):
  Allgemein, Aussehen, Bearbeiten, Werkzeuge, KI-Zugang, Gut zu wissen, Über HomeAce; one component
  per section (`Settings*Tab.vue`).
- **Two layouts** (`settingsWindow.isListLayout`):
  - **Tabs** (`SettingsTabBar`): words only, never scrolling sideways, never a second row. It opens
    on the tab used last (`PREFERENCES.settingsTab`, on this device).
  - **List → page** (`SettingsSectionList`): every section with its current values below the name
    and a badge only where it matters (AI access on/off, "N neu" for highlights not confirmed yet).
    A page has the head "‹ Einstellungen · name · ✕"; "Gut zu wissen" lists its topics, each a page
    of its own ("‹ Gut zu wissen"). Always up to 820 px (`SETTINGS_LIST_MEDIA_QUERY`), and wider
    whenever the tabs do not fit in one row: a hidden copy of the tab row in `SettingsTabBar`
    measures that on resize, on a language change and once the fonts are loaded
    (`reportTabsOverflow`). On a phone the window always starts with the list.
- **History steps** (`utils/settingsPlace.ts`): where the window stands is the route query
  (`?settings=<home|section>&topic=<topic>&step=<n>`), so the browser's back (a phone's gesture,
  Android's back key) goes exactly one step: topic → page → list → closed, and never leaves the
  HomeAce panel. The store only reads the place from the route and moves through `router.push`,
  `replace` and `go`, one move at a time. The list layout stacks start → section → topic, one entry
  each; a jump ("Mehr dazu", "Was ist neu → Zeigen") first goes back to where its chain branches off,
  so "‹" always leads to the parent. The tab layout keeps one entry for the whole window (another tab
  replaces it). "✕", Escape and a click outside go back `step` entries, so no entry of the window
  stays behind. With a confirmation open inside the window ("Theme löschen?", "Änderungen
  verwerfen?"), Escape closes only the confirmation; the window and the editor's draft stay. An
  address with the window open at start (a reload, a typed link) is closed at once: how many entries
  belong to the window is unknown there. Never use `history.pushState` directly:
  vue-router keeps its own state in every entry.
- Every setting is a `SettingsRow` with the `preference` behind it. The row shows where it applies:
  person = follows the user to every device, screen = only on this device (`PREFERENCE_SCOPE`).
  Tools and links have no preference and no symbol. The AI access belongs to the whole add-on, so its
  tab says so in a note instead. Outside the window the same row serves every setting that applies at
  once (sorting options, "Gleich einschalten"); its slot `below` holds what belongs under the hint, e.g. a
  field shown while the switch is on.
- **Settings per HA user** (`stores/preferencesStore.ts`): every `usePreference` of scope `user` is
  tracked. At start `load()` asks the backend who is there. With a HA user, the backend's values win;
  on the user's first visit through HA this browser's stored values are handed over (only values the
  browser really stored, so an unpicked default like the browser language is no choice). A change is
  sent after 400 ms (`PUT /api/preferences/:name`). Other open tabs pick it up on their next load.
  The browser always keeps a copy, so the app starts with the last values at once.
- Without a HA user (opened locally, in the demo) `settingsWindow.hasHaUser` is false: everything
  lives in this browser, every row shows the screen and the footer says "Ohne Anmeldung über Home
  Assistant …". With a user, the footer says "Gilt für <Name> auf allen Geräten" and explains both
  symbols.
- Tools ("Kategorien aufräumen", "Ordnung in einem Klick") and "Was ist neu" open their own windows;
  the settings window closes for them.
- **Gut zu wissen** (`SettingsGoodToKnowTab`): in the tab layout topics on the left
  (`GOOD_TO_KNOW_TOPICS`), text on the right; in the list layout the topics, each a page. The text is
  `SettingsTopicText` (`settings.goodToKnow.<topic>.title` / `.text` / optional `.together` / optional `.more`;
  `.together` only in "Was ist was": navigation, filters and search work like one big filter, 0.16.3). Where it fits, the switch sits
  at the text. A `SettingsRow` with `moreTopic` gets a "Mehr dazu" link to its topic
  (`settingsWindow.showTopic`). **New feature with a quirk → new topic**, in all five languages; it
  says how HomeAce behaves, never how it is built. The first topic, "Was ist was" (`columns`), is the
  one exception to "quirks only": it names the columns with a drawn sketch (`SettingsColumnsSketch`,
  CSS on the tokens, so it follows light/dark and the language; no screenshot to keep up to date). The
  sketch reuses the app's own words (`areas.viewFolders`, `detail.tabs.*`, `save.save`); change the
  sketch when the top bar, the detail tabs or the save footer move. The window opens on this topic.
  Topics and text scroll on their own (both columns `overflow: auto` in the fixed-height window), so
  the topics stay in place; a new topic starts at the top of its text. "Zahlen und blasse Ordner" (`filterCounts`)
  draws three folder rows like the navigation (found, faded, folder only) as its legend.
- **Link to the tutorial site** (0.17.1, `TUTORIAL_URL` in `constants/settings.ts`): a row "Anleitung mit
  kurzen Filmen" under **Über HomeAce**, built like "Alle Änderungen" (button `mdi-open-in-new`, `rel="noopener
  noreferrer"`, the hint says it is English and opens in the browser), and one line on top of **Gut zu
  wissen** (`SettingsWatchLine`, in the tab and the list layout; in the list layout only on the list of topics).
  The line is **no topic** (not in `GOOD_TO_KNOW_TOPICS`), so the site's own "Good to know" page does not list a
  link to itself; if it ever becomes a topic, add it to `LEFT_OUT` in `site/good-to-know.data.ts`.
- **Über HomeAce** ends with the maker's signature "crafted with ♥ by shadowtsw" (link to the GitHub
  profile, `AUTHOR_URL`). The owner wanted a personal note; it is the same English words in every
  language, like a hand-written signature, so it has no locale keys.
- **Rules:** a setting only exists when users really want it differently. Texts describe what the
  user notices, never how it is built (technical detail only behind "Technische Details").
- **Aussehen**: brightness (device), theme and own themes (user), see
  [../features/themes.md](../features/themes.md).
- **Pages below a section** (`SETTINGS_SUB_PAGE`, query `page`): "Theme importieren", "Theme als
  Text" and "Theme-Editor" below "Aussehen". A step of their own in both layouts (`openSubPage`): in
  the list layout start → Aussehen → page ("‹ Aussehen"), in the tab layout the tab and the page on top
  of it. Choosing another tab first goes back below the page. Each page keeps its action bar at the
  bottom.
- **Beside the window**: the editor's phone preview (`settings-window--with-side`, from 1260 px); the
  window keeps its 880 px and moves left, a click on the preview closes nothing.
- Scripts click the tabs by their class `.settings-window__tab` (`scripts/screenshots.mjs` and the
  comparison tools); keep the name.

## Keyboard

- `↑` / `↓` walk through the open list rows and open each entry (`useListArrowKeys` in EntryList, not inside inputs or dialogs).
- `F2` renames the open entry, in its list row when that row is visible, otherwise in the detail title
  (`useStudioWindowEvents`).
- **A key that already belongs to someone stays theirs** (Fund 108, 0.17.3): page-wide keys (`↑`/`↓`, `F2`, the
  menu key, Escape of a dialog) do nothing while the user types (fields and the code editor, which types into a
  `contenteditable` element: `isTypingPlace` in `utils/keyboard.ts`), in controls whose ARIA role brings its own arrow
  keys (menu, listbox, combobox, slider, grid, tree, radiogroup, spinbutton: `isArrowKeyTaken`), and when a handler
  already called `preventDefault` (the code editor closing its search with Escape keeps the dialog open). New
  page-wide keys use these two checks, not a list of tag names.
- **A control that walks across says so** (0.17.3, Session 144 Punkt 4, owner 22.12.): `aria-orientation="horizontal"`
  makes `isArrowKeyTaken` leave `↑`/`↓` to the page, the control takes `←`/`→` only. The segmented control
  (`SegmentedControl`, role `radiogroup`, 21 uses) does: `←`/`→` pick the choice before or after (round, past
  disabled ones) and the focus follows; `↓`/`↑` on it walk the list as before Fund 108. A new control with an
  arrow-key role brings its own arrows and its orientation; one without arrows of its own and outside a dialog may
  not take the role. Inventory 22.12.: the other radiogroups (area icons, cleanup names, helper types, "Schalter
  als" kinds, themes) and the list pickers (`ChoiceList`) lie in dialogs or popovers, where the list keys never
  walk; menus keep `↑`/`↓` (owner 22.12., Session 144 Frage 3); combobox and listbox fields have their own keys.

## Context menu

One menu for entries, entities, folders and areas (0.16 part B, dummy v60), built like `QuickMenu`: title
line with X, groups with headings, notes for what is not possible, a placeholder when nothing fits
("Für dieses Element gibt es hier nichts."), and a quiet last line how to reach the browser's own menu
(not on touch screens). It never scrolls sideways (owner, 0.16.0-test5): one column as wide as the menu, a long
title shortened with … (the full name in its tooltip), long lines wrap. Up and down it scrolls only when it does
not fit into the window (12px margin above and below).

| What | File |
| --- | --- |
| The menu itself (at the pointer or at the anchor, arrow keys, disabled and danger lines) | `components/common/QuickMenu.vue` |
| What is open, the next step of the same menu, focus back after a keyboard close | `stores/contextMenuStore.ts` |
| Opening: right click, long press, "⋮", menu key / Shift+F10; where the browser's menu stays | `composables/contextMenu/useContextMenuTriggers.ts`, rules in `utils/contextMenu.ts` |
| What each element offers | `composables/contextMenu/useStudioContextMenu.ts` (entities, entries, folders, areas, blueprint rows; the flow part from `useEntityMenu`) |
| "⋮" of a row or node | `components/common/RowMenuButton.vue` |
| The open menu and a drag stay with their entry when a fresh list has it under a new entity ID | `composables/studio/useHeldRows.ts` |

- **Marking an element:** `data-ctx="entity:light.kitchen"` on the row (`contextKey`); kinds `entry`,
  `entity`, `folder`, `area` (`area:` with an empty id is "Ohne Bereich"), `blueprint` (a row of the
  blueprint list, `blueprint:automation:homeace/x.yaml`; no "⋮" there, the row is a button itself) and
  `place` (a place on an own blueprint's recipe page). "⋮" carries the same key in
  `data-ctx-button`. The listeners sit once at the document (StudioView), so rows need no handlers.
- **Opening:** right click (at the pointer); long press on touch (550 ms, 10 px slop; the click that
  follows is swallowed); "⋮" (at the button; desktop on hover or focus, touch always; in the tree it sits in
  the node's action bar; on touch it is the only button of a folder or area row); menu key or
  Shift+F10 on a focused row (the first line gets the focus, Escape
  gives it back to the row).
- **Browser menu stays:** in fields, on selected text, with Shift+right click, and on a second right click
  while the menu is open. Android also sends `contextmenu` on a long press: within 800 ms it counts as the
  same press (`isSamePress`). Elements that use the right click themselves (the filter bar) call
  `preventDefault` first and are left alone.
- **Ticked rows:** a right click on a ticked row while others are ticked offers the bulk bar's actions for
  all ticked rows of that kind ("2 ausgewählte Entitäten").
- **Contents follow the app:** each line is an action the row, the bulk bar, the details or the tree
  already has. "Deaktivieren …" and "Löschen …" open the element's details first, because their dialogs
  list who still uses it. "Labels …" opens the `LabelPicker` next to the row. No "In HA bearbeiten" here:
  it lives in the details' tab bar with its own question about unsaved edits.
- **Entities:** first the open flow ("Hinzufügen zu „…“" with its sections and branches, or a note), then
  Ordnen (folder, area, labels, favorite) and Home Assistant (hide, enable/disable, entity ID). Disabled
  entities get a note instead of the flow part.

## Consistency

Owner, 2026-12-03: „gute software zeichnet sich durch konsistenz aus … die sollten wir beibehalten“. One kind of task
works the same way everywhere in HomeAce, so what users learn in one place carries over to the next.

1. **Look before building.** Before a new UI piece (in the app or the click dummy), find how the app already does the
   same kind of task (open, add, choose, move, delete, leave, undo) and use that: same place, same words, same feedback.
   The table below lists the patterns; the code wins when they disagree.
2. **No extra way for convenience.** When the app has two ways for a task, a new feature gets these two, not a third
   (2026-12-03: a "⊕" per list row next to dragging and "+ Mitglied" was taken out again).
3. **A new pattern only when nothing fits.** Name it to the owner as new, with the reason, before building it. Once
   agreed, it goes into this table.
4. **The dummy follows the app's behaviour too.** When the dummy behaves differently from the app, fix the dummy instead
   of building around it (2026-12-03: the dummy closed the detail on a folder click, and a whole narrowing mode was built
   around that before anyone noticed).
5. **A new rule means a full inventory.** When a row of this table gets a new rule (or an old one gets sharper),
   the same step goes through *every* place the rule covers in the app, closes the gaps, and adds a robot check
   that fails when one falls back (Leitstand, 2026-12-11: „neue Konsistenz-Regel = Bestandsaufnahme aller
   vorhandenen Stellen im selben Schritt“; the folders lit only under the pointer while flows and scenes lit from
   the start).

| Task | The app's way | Where |
| --- | --- | --- |
| Open something | A click on a row opens its details, for plain entities too since 0.16 part B (their old click menu is part of the context menu now) | `EntryListRow`, `EntityListRow`, `useStudioSelection` |
| Actions on one element | One context menu, built the same everywhere (right click, long press, "⋮" per row, menu key or Shift+F10); empty menus show a placeholder; see [Context menu](#context-menu) | `useStudioContextMenu`, `QuickMenu` |
| Jump by link to another detail | Jeder Sprung per Link in ein anderes Detail hat ein Zurück: eine Zeile oben links „← Herkunft“ wie aus der Durchsicht (owner, 2026-12-05: „gemäß konsistenz fehlt mir oft der zurück-button“). Several jumps go back one by one, each to the tab it started from (since 0.18 every open tab keeps its own way, and a link to something open in another tab goes to that tab, see [detail-tabs](../features/detail-tabs.md#what-a-tab-remembers)); opening something the normal way (list, navigation) ends the trail. A place deleted or renamed meanwhile is skipped, so "←" never leads into an empty detail. Entries and plain entities alike, phones too (the line takes the place of the arrow). Links today: rows of "Abhängigkeiten" (entry and entity), a group's members (settings and draft) | `detailTrailStore`, `useDetailBack`, `EntryDetailHeader`, `EntityDetail` |
| Text link that leads back | One look for every "← <where you came from>" (0.17.0, Session 56, inventory of the whole app): accent colour, 13 px, bold, no padding, no background, underlined on hover like the app's other text links (`.back-link:hover`; the arrow in front is underlined with the name); the class `.back-link` in `styles/base.css`; every one uses it, a component only adds its own place (margin, flex), never the look again (since 0.17.0, owner 15.12.: all four that had their own copy moved to it). Used on: blueprint detail (from an entry), filling in, sharing, "Blueprint daraus machen", the entry and the entity opened by a link, "Blueprint holen" and the values list of an entry. On phones the arrow-only `icon-btn` takes its place where there is no name to show (detail heads), and the settings window has its own "‹ name" (22 px chevron, a touch target). The step back inside a dialog is a normal button in the action row ("Zurück" in the wizards, "← Zurück" in the version compare). The robot compares the computed look of every reachable one (`pruefen`, case 89) | `styles/base.css`, `BlueprintFill`, `BlueprintShare`, `BlueprintImport`, `OwnBlueprintNew`, `BlueprintDetail`, `BlueprintFillList`, `EntryDetailHeader`, `EntityDetail` |
| Link inside a line of text | One look for every text that does something inside a sentence or hint line ("Weitere Taste prüfen …", "warum?" and "zurücknehmen" in the sorting overview, the "remove" link of a values note, "Alle" / "Keine" in the version target, "Bereich des Geräts ändern …", the entity ID suggestion, "Angleichen" of the name in the file (0.17.3), "Ersetzen durch „Erkannt“ (on)" in a state window): accent colour, bold, the size of the line around it, no padding or background, underlined on hover; the class `.text-link` in `styles/base.css`, a component adds only its place or a font size, never the look again (0.17.0, Session 72, inventory of the whole app: six own copies moved to it; "Weitere Taste prüfen …" was the first). The notify switch of the battery page is no text link (it is a segment of a framed pair) | `styles/base.css`, `BatteryHint`, `BlueprintValuesView`, `VersionTargetDialog`, `EntityPlaceForm`, `SortingOverviewStep`, `EntityIdField`, `NameInFileLine`, `StateWordNote` |
| Filled button | `.btn btn--primary` (accent) and `.btn btn--danger` (deletes or drops something), both in `styles/base.css`; no component fills a button itself. Under the pointer they keep ground and text and move a little towards the text colour (0.18, Fund 136: `.btn:hover` took the ground away and left light text on light). The danger button's text is `--surface`, which every theme, own ones too, keeps readable on `--err`. `styles/__tests__/colouredButtons.spec.ts` lays both over every theme and fails on a filled button of a component's own | `styles/base.css`, `ConfirmDialog`, `LabelDeleteDialog` |
| Row under the pointer | Rows of lists and of the folder tree have 2 px of air between them, always (0.17.3, owner 23.12.): the row is 2 px lower and keeps its total height (every row of the navigation 30 px + 2 px, 38 px on touch: folder rows by `margin-top`, fixed rows and areas by the grid gap; entry and entity rows 2 px less padding + `margin-top: 2px`; where the container already has a `gap` of 2 px — shortcuts and areas of the navigation, the fill list — the air was there already (the navigation rows there went from 32 to 30 px, owner 24.12.); in the entity picker also its own rows: held, missing, "Alle im Bereich"). `margin-top` and not `margin-block`, because the vertical margins of siblings in a block container collapse. Every clickable row (lists, "Abhängigkeiten", tree, context menu, pickers, settings window, group members) gets `background: var(--hover)`: the theme's text, see-through, at least 1.3 : 1 on every ground in every theme (owner, 2026-12-05: „der hover marker ist etwas unscheinbar“). No own hover colour per component, no left stripe. Selection keeps its own look and wins over the hover (open row: surface and frame; ticked or picked: `--accent-soft`; the drop target of a drag), so in scoped styles a state that sets a background names its `:hover` too (`.row--active, .row--active:hover`), because `.row:hover` weighs more whatever the order; `styles/__tests__/selectionOverHover.spec.ts` guards it. Keyboard focus keeps the accent outline. Buttons and chips keep theirs. **A chosen state stays chosen and readable under the pointer** (0.17.0, Fund 32: the chosen suggestion in a value window turned white on white): every state that sets a colour names its `:hover` (and a row also `:focus-visible`) with the same look, and a filled pill shows the hover by a ring only; the guard also checks chips (`selectionOverHover.spec.ts`), the robot reads the computed colours in four looks (`pruefen`, case 99). Inventory 2026-12-17: the chips of `ChipEditorSuggestions` and `EntityPickerCriteria` and the focus of the picker rows were the gaps | `styles/tokens.css`, `utils/themes/tokens.ts` (`hoverOf`), [../features/themes.md](../features/themes.md) |
| Show where it lives | The folder of the open entry or entity is one link line below the title (`FolderLink`, one component for both headers, 0.17.3, Fund 107): accent colour, on hover and focus a frame and the list symbol; without a folder it says "Ohne Ordner" and leads to "Ohne Kategorie". Click: the list shows that folder and the open one stays open with its row in view; for an entity the filter "Entitäten" is switched on beside the chosen ones, if it is missing (`useShowFolder`). A plain entity's row can lie behind "Weitere … anzeigen" (groups show 150 entities at first, in a big house "Ohne Kategorie" has more): the list does not open the pages by itself (measured in the browser: about 0.8 s for 750 more rows, too slow), nothing scrolls, and the button names the open entity: "Weitere 1.350 anzeigen (darunter „Wohnzimmer Temperatur“)" (`list.moreEntitiesWithOpen`, owner 23.12.). Robot: `pruefen` case 166 | `components/common/FolderLink.vue`, `composables/studio/useShowFolder.ts`, `EntryDetailHeader`, `EntityDetail` |
| Several things open at once | The row of open tabs above the details (0.18, new pattern, owner on dummy v96): a click in the list opens in the active tab, "+" makes an empty one, "x" closes without a question, five at most. Dragged from the list, an entry or entity opens in a new tab (onto "+" or the free space), in place of a tab, or in the window of an empty one. One entry is open in one tab only; every way of opening one goes to its tab. There is no "open in a new tab" in menus. Phones have none. See [../features/detail-tabs.md](../features/detail-tabs.md) | `OpenTabsRow`, `detailTabsStore` |
| Something shown from before | An entry opened again stands there at once; while its state is known to be old and HA takes its time, one quiet line at the bottom of the details says "Stand von vorhin …" (the place and look of "Automatisch gespeichert"), or the save footer when there are unsaved edits; saving waits. No message, no dialog (0.18) | `EarlierLine`, `useReconciling`, [detail-cache](../features/detail-cache.md) |
| Look elsewhere while working | A folder or area in the navigation changes only the list; the open entry stays open (exception: "Durchsicht") | `useStudioSelection.selectCategory` |
| Folders or areas | The "Ordner \| Bereiche" switch at the top of the navigation; no second tree anywhere else | `CategoryTree`, `AreaNav` |
| Put entities into the open thing (flow, scene, group) | Drag from the list onto the target, or the target's own "+ …" button with a picker that searches everything ("+ Gerät hinzufügen", "+ Mitglied", the section buttons of a flow). Phones: the button (for flows also the entity's context menu), no dragging next to the detail. No add buttons in list rows | `FlowView`, `SceneEditorView`, `useEntityMenu` |
| Dragging | A press of the mouse or a pen becomes a drag only after 10 px (`DRAG_START_PX`, one number for every drag, the time line included; a finger on the time line keeps 4 px), so a shaky click stays a click; no hold time (0.17.0, Demo-Fund 4). A drop that changes something in HA at once offers "Rückgängig" in its message (see "Undo after a drop"). Drop areas light up when the drag starts: fitting ones only finely dashed, the one under the pointer gets a strong frame, a tint and a light shadow, the others step back; a floating sign says "Loslassen: …" or, in grey, why not, and only the area under the pointer shows it (0.17.3, owner 23.12.: no sign on the other areas, the card at the pointer says the same words in the same colour: in a flow the sign of the section under the pointer takes text and colour from the card itself, `pointerSignOf` of `useFlowDrops`, read from the drag status, so the two never disagree, also over a block's own place or an open branch; over the head of a section that fits, neither says anything). Resting about 0.7 s on a folded block of a flow opens it, and it stays open (0.17.0, Fund 16 F2; one place for every drag onto a flow: `useFlowFolds.dwellOver`). The chip at the pointer is a handle with a card (`DragGhost`, 0.17.0, owner 16.12.): the round icon is the handle, its middle sits on the pointer; the card hangs at it below and right (corner 8 px past the pointer, so the row under the pointer stays free), at the window's edge left or up instead. The card has two rows, about 320 px wide at most: the name (cut with "…", "+N" for ticked rows) and what letting go does (wraps, never cut off); green frame when it fits, grey with the reason when not, always opaque, no swinging. Escape or letting go where it does not fit: the chip flies back to its row, and while it flies nothing scrolls along or lights up. A right click while dragging (no browser menu then), a move without the button held or a new press (the button came up where the page did not see it) end the drag without a drop. Devices only onto fitting tiles (the fill list, `DRAG_KIND.device`), areas of a target only onto a target's tile (`DRAG_KIND.area`, 0.17.3, Fund 59; the kinds in `composables/dragDrop/dragKinds.ts`), blueprints only onto folders (`DRAG_KIND.blueprint`), a block of a flow only into lists of its kind in its own flow (`DRAG_KIND.block`, 0.17.0, Fund 14: a line shows the place between two blocks; without dragging "⋮ → Verschieben nach …", a second menu at the same place like "Wohin genau?"); every other place refuses them in grey (`refusalKeyOf`). A tile of an own blueprint goes only into the groups of its card; over the flow the sign says so and names the way that works (0.17.0, Fund 43). A disabled entity drags too: folders take it, flows, scenes and groups refuse it in grey with the reason (0.17.0, Fund 8) | `FlowView`, scene editor, `composables/dragDrop/useDragSession.ts` |
| Drop areas light up from drag start | Every place a drag can land says from the first move whether it takes it, not only under the pointer (inventory 2026-12-11). Each `DropZone` answers `ready(drag)`: `ok` (finely dashed frame), `no` (steps back) or `none` (not its business). **One look for all places** (0.17.3, variant "Ruhe, bis du da bist"): `outline: 1px dashed color-mix(in srgb, C var(--drop-fit-share), transparent)` for a fitting place (no fill), `outline: 2px solid C` + `background: color-mix(in srgb, C var(--drop-here-tint), ground)` + `box-shadow: var(--drop-here-shadow)` under the pointer; `C` is the colour of the place (accent, section colour, scene, helper), the three numbers live once in `styles/dropTarget.css`, each place writes its own rules; `styles/__tests__/dropTargets.spec.ts` reads the fourteen files and demands the numbers (and forbids the old forms). `v-drop-zone` marks every zone with `data-drop-zone` and, while a drag runs, with `data-drop="ok\|no\|none"`; zones that appear during the drag get it too. One rule answers `ready` and `over`, so the frame and the sign never disagree. Places today: folders, folder sorting, "Ohne Kategorie", areas, flow (FlowView, SlotLane), scene and group (`useSignZone`), blueprint groups and tiles (RecipeView, fill tiles; the tile of a place for own steps answers as its place, Fund 26), the open tabs above the details (0.18: each tab, "+" with the free space of the row, the window of an empty tab; `useTabDrop`). A tile of an own blueprint, dragged, is taken only by the groups of its card: the flow, folders, "Ohne Kategorie", areas and "Ohne Bereich" answer `no` and say why in grey (flow 0.17.0, navigation 0.17.3), none stays silent. A file from outside lights the "Blueprint holen" card as soon as it enters the window (`useFileDragNearby`, only drags that carry files; the browser's own pointer stays, no chip). The schedule's time line has its own rows (see "Times on a time line"). The robot checks it after every drag start (`pruefen`) | `useDragSession` (`DROP_READY`), `useEntryDropTarget`, `useFolderDrag`, `useSignZone`, `useFlowEntityDrop`, `useFillTileDrop`, `useFileDragNearby` |
| Waiting while something moves | Rows that move stay faded with a spinner and locked (no dragging, no ticking, the reason as a hint) until the whole move is done; the target folder shows a spinner, and "done / total" when several go. While a move runs, folders refuse a new drop with "Wartet: es wird gerade verschoben", and the bulk bar waits. A drop on the folder the rows lie in already is refused with "Liegt schon in …". The message after counts only what moved, names what lay there already and what could not move (with the reason; those stay ticked). Entries and entities alike (0.17.0, dummy 86). **Giving areas waits the same way** (0.17.1, Fund 48): a drop on an area, on "Ohne Bereich" and the dialog "Bereich" for several are a run of kind `area`; the area shows the spinner and "done / total" (`MoveProgress`, one small component for folders, "Ohne Ordner" and areas), the rows say "Bekommt gerade den Bereich …", a second drop is refused with "Wartet: es wird gerade verschoben" (a folder run and an area run make each other wait), "Rückgängig" runs with the same display. "Liegt schon in …" only for the **own** area (one that stands there only derived may be dropped); on "Ohne Bereich" a row without an own area is refused with "Hat keinen eigenen Bereich" (several: "Keiner der N …") | `stores/moveProgressStore.ts`, `useEntryMoves`, `useAreaActions`, `useEntityBulkMove`, `EntityListRow`, `EntryListRow`, `CategoryTreeNode`, `AreaNavNode`, `common/MoveProgress.vue` |
| Undo after a drop | Every drop (and the same action from a menu or dialog) that changes HA at once says so in the message at the bottom with "Rückgängig" (`toasts.show({ …, undo })`), the message then stays 6.5 s. Undo puts every row back where it lay itself: ticked rows from different folders or areas each to their own, never all into one; only what really moved goes back; then "Rückgängig gemacht", or what could not go back with the reason. Today (inventory 2026-12-13, 0.17.0, Demo-Fund 4): entry, ticked entries, plain entity and ticked entities into a folder or onto "Ohne Kategorie"; entries onto an area or "Ohne Bereich"; folder sorting. Drops that need none: into an editor with a save footer (flow, scene, group members, own blueprint groups, fill tiles, the schedule's time line) are unsaved work ("Alles rückgängig"/"Verwerfen"; scenes that save themselves have "Alles rückgängig"), a blueprint onto a folder only opens the filling in, a file onto "Blueprint holen" only shows the preview. A new drop that changes HA at once brings its "Rückgängig" and goes into this list. **"Löschen" in a flow has its own although the flow is a draft** (0.17.1, owner 19.12.: the trash stands at the row now, one click and no question, and "Verwerfen" would throw away everything else too): "„Licht Küche“ gelöscht" with "Rückgängig" after a block, an option or "Sonst" went, by the trash or the ⋮, see [flow-editor.md](../features/flow-editor.md#copy-and-delete-at-the-row). Messages with "Rückgängig" are never put together, even with the same words: each takes back its own | `useEntryMoves`, `useEntityBulkMove`, `useAreaActions`, `useFolderOrder`, `stores/flowUndoStore.ts`, `stores/toastStore.ts` |
| Copy and delete at the row | A block of a flow has copy and trash right at its row, before the "⋮" (0.17.1, owner 19.12.), like the buttons of a navigation row: on hover and keyboard focus, 28 px, with the words of the ⋮ as tooltip. They are lines of the ⋮, never a second way: what is missing or grey there is missing or grey at the row. Where there is little room (the whole flow below 800 px, measured on the flow, not the window) copy stays in the ⋮, the trash does not; on touch there is only the ⋮ | `FlowBlockButtons.vue`, `useBlockMenu.buttonsOf` |
| Unsaved work | Work in an editor with a save footer (flow, scene, helper, group and template settings, a blueprint flow's values, a new group, a filled blueprint, an own blueprint or one from "Blueprint daraus machen") goes to HA only with "In HA speichern" (or "In HA anlegen"); a footer that saves calls it the same everywhere, in en "Save to HA" (`save.save`; the values of a blueprint flow and the blueprint import said "Save in HA" in en until 0.17.0); changes stay when the tab or the entry changes; the row shows the yellow dot (`--warn`), the save footer and, since 0.18, its open tab the same dot; closing the browser tab asks first (blueprint work, a changed theme draft and an edited card under "Eigenschaften" too, `useStudioWindowEvents` with `useUnsavedWork`, Session 36 R36-8, Session 269 F2), and so does logging out in HomeAce's own container. A draft that is not in HA yet is such a row too, never a banner of its own. Not drafts: the cards under "Eigenschaften" ("Identität", "Ort", "Anzeige in Home Assistant") have their own "Speichern" and no dot, and what was typed goes when the tab or the entry changes; while it stands there, closing the browser tab asks (a new form of this kind calls `useUnsavedForm`); single actions apply at once (drag or "Verschieben" into a folder or area, rename in the list or title, on/off, hidden, aliases, labels from the menu or the bulk bar, a label itself, create, duplicate, delete); scenes with "Szenen automatisch speichern" save themselves. "Gut zu wissen → Speichern" says so (0.17.0); a new action that applies at once belongs into that text | `EntryListRow`, `SaveFooter`, `useStudioWindowEvents`, `useUnsavedForm` |
| Several at once | Tick rows, then the bulk bar of the list; labels through the `LabelPicker` at the bar (entries and entities) | `EntryList`, `EntryBulkBar`, `EntityBulkBar` |
| Choices, waiting buttons, closing popups | See [Rules](#rules): `SelectField`, `FolderPathField`, `SegmentedControl`; `:aria-busy`; two ways to close plus Escape | – |
| Edit fields | Three forms. *A form* saved by a button: the label above every field, the fields in a card with its heading above it, like "Eigenschaften" (`FormSection`, `FormField`). Long values (name, folder, labels) take the full row, short ones (area, icon) may share a row in pairs (`isHalf`), never a grid that spreads the fields by itself (`auto-fit`); the grid narrows with the column, not the window (below about 520 px one field per row; from 1100 px of card every field takes one of the two columns, see "Wide screens"). A dialog or popup is the card itself (`isFlat`). Something new in HA, and the properties of an entry or entity, get two cards, one below the other (on a wide screen with the other cards in two columns, see "Wide screens"): **Identität** (name, icon, labels) and **Ort** (folder, area), each with its own "Speichern"; the word is "Ordner", never "Kategorie" (only "Ohne Kategorie" in the navigation and the tool "Kategorien aufräumen" keep HA's word). *A setting* that applies at once (one switch or choice): a row with text and hint on the left, the control on the right (`SettingsRow`, in a card `FormSection isRows`), e.g. "Gleich einschalten" below the two cards. *Read-only facts*: label on the left in a fixed column (`dl`, "Status"). On/off is always `SwitchToggle`; checkboxes only tick rows. Rules written as a sentence ("Wenn … dann …") keep their words between the fields. New forms use the components from the start | `FormSection`, `FormField`, `SettingsRow`, `SwitchToggle`, `BlueprintFill` |
| Scrolling in a popup | Popups scroll only their own content; the page behind stands still (owner, 2026-12-08, 0.17-Fund 6: „das sollte einfach den scroll des darunter liegenden contents verhindern“). Every popup, menu, choice list and dialog marks its scrolling part with `data-own-scroll` (`OWN_SCROLL_ATTRIBUTE`) and calls `usePageScrollLock` while it is open (`isActive` for a list that stays mounted while closed). The wheel or a finger then moves only that part, and only as far as it goes: at its end, or in a list too short to scroll, nothing moves behind it, and the popup stays open. Outside it the page does not scroll by wheel; scrollbar and keyboard still do, and the popups that close on a page scroll close then as before. Ctrl+wheel still zooms. The CSS (`overscroll-behavior: contain`) is one rule in `base.css` on the attribute, never one per component. Popups nest (the icon search in the label picker, a choice field in a dialog): the nearest marked part decides | `composables/panels/usePageScrollLock.ts`, `styles/base.css`, `DialogFrame`, `QuickMenu`, `SelectField`, `FolderTreePanel` |
| Wide screens | Use the width by arranging, never by stretching (owner 12.12. on dummy v87, 0.17.0: „sollte nicht so riesig werden“). One number, **1100 px of content** (`WIDE_LAYOUT_FROM`; container queries cannot read a variable, so it is written out and `constants/__tests__/wideLayout.spec.ts` checks every one). Below it everything stays as it was, phones included. Kinds: *a page of cards* (several cards with their own heading: "Eigenschaften", "Abhängigkeiten", the settings of a group, template or "Schalter als …", a new group, "Blueprint holen" and "teilen") stands in two columns through `CardColumns`; the page names which cards go left (`start`: what it is and where it lives) and right (`end`), narrower they stand `start` first, so the order never changes. A card that takes things dragged from the list (a drop area, e.g. a group's "Mitglieder") stands left (`start`), close to the list (owner 17.12., 0.17.0, Fund 31: the drop area on the far right was unhandy). *A form card* (`FormSection` alone over the width, e.g. a blueprint's "Identität", helper settings) puts every field into one of two columns in reading order, so the card gets flatter. *Rows* (versions, "Benutzt", "Benutzt von") put their extra (note, state, "+2 weitere") right behind the main text, never at the far edge, and from 1100 px of row stand in one flat line; the chevron that opens stays at the edge. *Lists of cards* in the Durchsicht stand two side by side. *Work surfaces*: flow and scene stay at 980 px for now; a schedule's week uses the full width (owner 13.12.: a time line gains room per hour and finer dragging), the details beside it keep their 290 px. *Running text* (the "So funktionieren Versionen" box, hints) stays narrow, *windows* keep their size. Never: one field alone across the wide column, an extra 1500 px away from its text, fields that spread by themselves (`auto-fit`). A new page says which kind it is; a new kind of place goes into this row first (rule 5 above) | `CardColumns`, `FormField`, `VersionRow`, `DependencyUseRow`, `BlueprintUsers`, `CheckupCardView`, `EntryDetail` (`--work`) |
| Dialog size | Fixed size with a scrolling area; a click inside never makes a dialog grow or shrink. `DialogFrame` gets it with `isFixedHeight` | `SettingsWindow`, `VersionCompareDialog`, `DialogFrame` `isFixedHeight` |
| Words | HA's own words for HA things (e.g. "Mitglieder verstecken"); the columns are Navigation · Liste · Details | locales |
| Formulas (templates) | One formula window everywhere (0.17 #7, owner 08.12.): the app's picker with "In Formel einfügen" on top, `CodeEditor` (Jinja2) below, then a blank line, "Ergebnis jetzt", a blank line, "Beobachtet". The flow shows two simple patterns in words ("Wert von [X]", "[X] ist an/aus") and every other formula as written; red only for an entity HA does not have. A value of an action switches between "Fester Wert" and "Helfer oder Formel" in one window of one size (0.18). Beside the chosen entity a choice says what of it goes in: "Zustand" or an attribute (0.18). See [../features/templates.md](../features/templates.md) | `FormulaEditor`, `FlowBlockChip`, `EntityPickButton` |
| Size of picking windows (0.17.1, Fund 50) | The windows of the flow editor that pick from a list keep one size (`constants/pickerWindows.ts`): entity 480 × 560 (also the picker of a scene's devices and of a group's members), states 380 × 460 (510 with a line above the buttons), limited to the viewport, the height fixed while one clicks, the action row always visible; on a phone the sheet has no width of its own but the same fixed height (entity and switchable values 460 px, states 380 px, 50 px more with a line above the buttons, at most 75vh), so searching never moves it. Other windows keep theirs; a time field that can switch to a helper ("um 06:15" with "Helfer") opens the large entity window, so the switch changes nothing. Resizing by hand comes in 0.17.2 | `ChipEditorPopover.vue` (`useChipEditorSize.ts`), `EntityPickButton.vue`, `SceneDevicePicker.vue`; guard: click case 114 |
| One entity or entry as a row (0.17.1, Fund 52) | The face of a row is `ThingFace`: tile (an entry in the color of its kind with its own icon, second line "Skript · Bereich"; an entity with its domain's grey symbol, "Gerät · Bereich", its state on the right), name, second line; the entity ID only with "Technische Details", or when another entity has the same name (next row). The rows keep what they do themselves (tick, ⋮, pencil, switch, play: only the normal list; the drag handle `row-grip`: normal list and fill list; the tick and frame for "already in", pale rows with the reason, the sign on the open entry: fill list). A new place that shows things as rows uses `ThingFace`, never a third copy of sizes and colors. An entity's device stands in the second line of the picker and of the fill list only where the shown name does not say it already (`utils/entities/entityWhere.ts`, not inside the picker's device card; without an area the device alone). `DependencyUseRow` ("Abhängigkeiten") looks alike but has its own parts ("+2 more", the missing-state sign, the chevron) and stays | `components/common/ThingFace.vue`, `EntryListRow.vue`, `EntityListRow.vue`, `FillListRow.vue`, `EntityPickerRow.vue`; `entrySubtitle` in `utils/entries/`; guard: click case 114 |
| Same name twice (0.17.3) | Two **active** entities with the same full name (as HA shows it: device plus entity; trimmed, runs of blanks as one, letter for letter, "Flur" is not "flur"; an entry counts with the name the list has) are told apart by their entity ID, also without "Technische Details" (owner 20.12. and 23.12.: two "… Thermostat Mitte Temperatur" of one thermostat, where the device name does not help). No new look. **A row** shows the ID in its second line exactly as "Technische Details" does there: the normal list (entities and entries), the entity picker, the fill list of a blueprint, "Abhängigkeiten" (what an entry uses), the devices of a scene, the bundles of "Entitäten sortieren", and the line under the title of a detail (entry and entity), so it is clear which of the two is open. **Where only the name stands** the ID follows it small and grey (`SameNameId`): a chip of a flow, each name of an entity list, the name in a formula read as words ("Wert von …"). A twin that is disabled in HA does not count (HA offers it nowhere), so it stays quiet; renaming one of the two takes the ID away from both, by itself. One source: `lookupsStore.doubleNameIds`, computed once over all entities (`doubleNameIdsOf`); rows and chips only ask `has` and never compare names themselves (a home has 1,500 entities and more), and a new value of an entity does not compute it again. On a chip the ID is a field of its own (`sameNameId`, `itemIds`), never part of its text: sentences, the folded line and the IDs of triggers read the text. **Not covered** (the name stands inside a text there, or the place shows no choice): a tile of a blueprint whose value names more than one thing ("A, B + 2", an entity beside an area, "ohne …"; a tile that holds exactly one entity carries the ID after its name, `FillValueName`) and a place in a recipe's flow, a device block (HA's own sentence in the title), a field that takes several entities as one text, `target.exclude` ("ohne …", only in `flow-editor.md`), the folded line of a block, the sentences of "Ausgelöst durch", formula chips in the flows of a blueprint (`markFormulaChips` runs only in `useDisplayFlow`), the formula editor after "Entität wählen", the result of a formula and "Ausprobieren", the result step of "Entitäten sortieren", the affected entities of a device in `DeviceAreaDialog` (`shortName`, shown only, nothing is chosen there), the card at the pointer while dragging, toasts, and the rows "Wird benutzt von" (`DependencyUserRow`: entries can share a name too, but the row has no second line for the ID; the head after the click shows it). The lines of the version comparison carry the ID inside their text (`chipText`), so a switch between two twins shows as changed. A new place that shows an entity by name asks `doubleNameIds` the same way | `utils/entities/doubleNames.ts`, `stores/lookupsStore.ts`, `components/common/SameNameId.vue`; rows: `EntityListRow` (asked by `ListGroupEntities`), `EntryListRow`, `EntityPickerRow` (asked by `EntityPicker`), `FillListRow`, `DependencyUseRow`, `SceneDeviceRow`, `SortingBundleEntities`, `EntryDetailHeader`, `EntityDetail`; chips: `utils/flow/toDisplayFlow/sameNames.ts`, `markFormulaChips`, `FlowBlockChip`, `FlowChipFormula`; guard: click case 174 |
| Symbol in the head of a detail, colour of what it is (0.17.3) | One tile for every detail head (`components/common/HeadSymbol.vue`, 46 px; its test names the heads and fails on a copy): an entry in the colour of its kind (`kind-*`; a new group as the helper it becomes), an entity grey (paler when disabled), a blueprint in the blueprint colour (`kind-blueprint`, red when HA cannot load it). A thing shows its colour on its own symbol (row, head, card at the pointer) and on a chip that names it ("Aus Blueprint: …"); navigation rows, menu rows and buttons that only lead to it stay without (owner 23.12.). |
| Times on a time line | `AnchorTimeline` (0.17.0, new pattern, owner 10.12. on dummy v77–v82): rows (days) with the time running across, items with an anchor at each end. Drag the item to move it, an anchor to make it longer or shorter, a free spot to draw a new one; the rows light up like every drop area and a sign says "Loslassen: …" or why not; Escape, a right click or the button lost put everything back. The chosen item is filled with the accent, the ones that change along are framed. Every item is a stack of its own (normal 0, under the pointer 1, chosen 2), so at a shared edge the grip of the chosen item comes first and with nothing chosen the item under the pointer wins (0.17.1, Fund 51). Details beside it (below when narrow), never a dialog per value (owner 08.12.). The caller decides what a gesture does. Used by the schedule helper ([../features/schedules.md](../features/schedules.md)); the planner will reuse it | `components/common/timeline/AnchorTimeline.vue`, `useScheduleEditor` |
| Technical text (YAML, templates) | `CodeEditor` (0.17 point 6, new pattern, Leitstand 08.12.): line numbers, colors from the tokens, bracket pairs, Ctrl+F, fixed height (8 lines) scrolling inside; Tab indents, Escape then Tab leaves; `insertAtCursor` for buttons beside it. CodeMirror in a chunk of its own, loaded the first time such a field shows. It edits text only: the backend checks. `isReadOnly` shows a text to select and copy, `markedLines` frames lines in the accent color all round ("Blueprint teilen") | `components/common/CodeEditor.vue`, `codeEditor/createCodeEditor.ts` |
| Help with a picture | A sketch made of the app's own parts (0.17.0, new pattern, owner 11.12. on dummy v84): buttons, menus and fields drawn with the tokens, never a screenshot or another site's look, light and dark alike. It stands where the task is and is always shown, nothing to open; the sketch is `aria-hidden` and a sentence below carries the help. Marked parts use the accent frame, a place to paste a plain solid frame: dashed stays for drop areas. First use: "Import Blueprint" link in "Blueprint holen" | `BlueprintImportHelp` |
| Sharing something of one's own | Only one's own things are shared (themes, own blueprints), with "Kopieren" (clipboard, for a forum code block) and "Exportieren" (a file the browser saves, `utils/downloadText.ts`). Where the clipboard is closed (HA over plain http), themes open the page "Theme als Text". **Named exception** (owner 11.12., sharing question 7): "Blueprint teilen" shows the text on its page already, so it selects that text for Ctrl+C and says so in a line above it, instead of a page of its own. A blueprint goes through its own page first ("Bevor es rausgeht", what stays at home, our check), never straight from a button | `useThemeSharing`, `BlueprintShare`, [../features/themes.md](../features/themes.md#sharing), [../features/blueprints.md](../features/blueprints.md#sharing-an-own-blueprint) |
| A button that cannot act now | It says why on the click, not only in a tooltip (owner, 0.17.0, Fund 19: „ich habe das grau nicht mal bemerkt … beim draufklicken ein kurzer hint toll gewesen“). Dimmed (`btn--dimmed`, icon buttons too), `aria-disabled` instead of `disabled`, the reason as tooltip; a click does nothing and shows the reason next to it in the warning colour (`MissingNote`, `data-blocked-reason`); a tick box in a list row shows it in place of the second line. The reason goes when the block ends; a block that may end within a blink (HA has not answered yet, `briefBlockOf`) leaves it readable for 2 s after the click and never runs the click by itself (Fund 145). One piece for all: `useBlockedReason` (the save footer and "Neuer Helfer" use it too). Limits count: a maximum ("Höchstens 20 Regeln …", 500 members, own themes) and the last option of a dropdown say so. Places today (inventory 2026-12-14): blueprint "Löschen" in the details, "Umstellen" after "Blueprint daraus machen", "Als Leuchte … anzeigen", the buttons of both bulk bars while a move runs, tick boxes of rows that move or have no registry entry, "Als eigenes übernehmen" / "Kopie bearbeiten" of themes, battery "Regel", group "+ Mitglied", the last option of a dropdown helper, "ID ändern" in "Entity-ID ändern" while the references are searched ("Die Verweise werden noch gesucht.", since 2026-12-23), the label picker's rows that would add a 51st label ("Höchstens 50 Labels pro Eintrag.", the reason in place of the footer line, since 2026-12-27), "+" of the open tabs with five open ([detail-tabs](../features/detail-tabs.md), 0.18), saving a flow, an entity's cards and aliases and "Zurückholen bestätigen" until HA has answered about a state from before ([detail-cache](../features/detail-cache.md), 0.18). Not so, on purpose: buttons whose reason already stands visibly next to them before the click ("Teilen" until saved, the chip window's "Entfernen", the brightness and theme rows of the settings, a flow's mode, a group's kind), grey menu lines with their reason as second line, and what explains itself ("Speichern" without a change, arrows at the first or last row, buttons while saving). A new place that locks with a reason uses the piece; the robot guards it (case 84)  Also a whole column: while a blueprint is filled in and the navigation has nothing to narrow, it is dimmed and a click, Enter or Space names why at its top (`NavLock`, 0.18, Fund 204; guard: click case 209). | `useBlockedReason`, `MissingNote`, `SaveFooter`, `NavLock`, `styles/base.css` |
| A list row fills a place in the flow | A row of the fill list for a place for own steps does the same by drag and by click (0.17.0, Fund 21): dragged, the lane lights up like a flow section and takes it like any entity; a click puts it at the end of the lane's own list through the same choices menu as a drop there. The line above the rows says what a click does before the click. No new pattern: the click twin of dropping, as "Wohin genau?" in the entity context menu is. The place's tile takes the same drop (0.17.0, Fund 26): no rules of its own, it lights, refuses and asks as its place, the sign "Loslassen: … in „…“ · als letzter Schritt", the menu at the tile, the step at the end of the place. Letting go on any tile marks nothing, as a drop into the flow: the list column stays as it was; only a click on a tile marks it (0.17.0, Fund 28). **Letting go on any tile never moves the page** (0.17.0, Fund 36, inventory 2026-12-17: the place tiles opened the folded "Ablauf" and scrolled to the new step; value tiles in all groups, "Das brauchst du" included, never moved): the flow stays folded or where it is, the tile flashes with its new count, "Zur Stelle" goes there when wanted. A click on a row of the place's list while the "Ablauf" is folded does the same at the tile (Fund 37; before, it did nothing); with the lane shown it goes to the lane, as Fund 21. An own blueprint has no drops onto tiles (its tiles move into groups, see "Putting things in order") | `BlueprintFillList`, `FillListRow`, `SlotLane`, `useFlowEntityDrop` (`appendTo`), `blueprintFillStore`, `useSlotTileDrop`, `SlotTileChoices`, `useEntityChoices`, `utils/blueprints/slotEnds.ts` |
| Putting things in order | Things of the same group stand in an order the user sets: the blocks of a flow (Fund 14: dragged by the head, "⋮ → Nach oben / Nach unten", "Verschieben nach …") and, the same way, the ingredient tiles of an own blueprint's card (0.17.0, Fund 22: dragged within their group, the context menu's "Nach vorne / Nach hinten"): drag after 10 px, the group lights, a line shows the place, the sign says "Loslassen: hierher …" or why not in grey, the moved one flashes, "Verwerfen" and Escape take it back. A tile dropped on a group of another mode changes its mode (Pflicht / Optional / Fest), it is no reordering. The options of "Auswählen" move only through the ⋮ at their head ("Nach oben / Nach unten", 0.17.0, Fund 39), not by dragging yet | `useRecipePlaces`, `RecipeCard` (`data-reorder-group`), `utils/blueprints/tileOrder.ts`, `useFlowBlockDrop` |
| Long names | A name inside a tile, chip or block wraps (`overflow-wrap: anywhere`, grid tracks `minmax(0, 1fr)` so a long word never widens its tile): the recipe and fixed tiles, the values on a tile, the chips in the flow. One line with "…" and the whole name in `title` only in list rows (entry list, blueprint list, fill list), the folded line of a block and the picker-like controls of fixed height (the entity button of a condition row). **Blocks of a flow** stand in `.flow-stack` (`styles/base.css`: a grid with `minmax(0, 1fr)`), every list, branch, place and the block itself, so a long formula or word never pushes the column wider (0.17.1, Fund 49; before, the "⋮" of every block slid out of sight). In a block narrower than 440 px (container `flow-head`) a value goes on right after its label like text, a formula below it. Click case 87 puts 100-character names into the demo (0.17.0, Fund 24), case 111 looks for anything that stands out at 821 to 1366 px | `RecipeTile`, `FixedTile`, `FillValue`, `FillListRow`, `ConditionalRow`, `FlowBlock`, `FlowBlockChip` |
| A click that ends a run | Writing an automation or script makes HA reload it, which ends a run in progress. Every place that writes one says so **before** the click while it runs, as a hint in the warn colour with the play icon, never a lock and never a dialog of its own: „Läuft gerade: … bricht den Durchlauf ab“ (owner 21.12., 0.17.3 question 6 and Fund 114). Asked from HA every 5 s while the place is open (`useRunningNote` for one flow, `useRunningRows` for rows; `POST …/flows/running`); a failed question counts as "nothing runs". The places: the save footer of the flow editor (`FlowSaveFooter`, the sentence of the values view), the values of a blueprint automation, "Auf Version N umstellen", an own blueprint saved with a plan, "Übernehmen", the name field and "Angleichen" (field, check-up rows), "Zurückholen bestätigen" in the version dialog (`VersionRestoreNotes`, the line keeps its place), "Die letzten 20 merken" (`RunKeepMore`) and the rows of "Entity-ID ändern" while the places are renamed too (`RenameReferenceList`) and the rows of "Bisherige Blueprint ersetzen?" (`ImportReplaceDialog`, first line of the row of an automation that runs). New lines use `components/common/RunningLine.vue`. Only where there is no place before the click (rename in the title or the list) a toast says it after. Whether saving is allowed never depends on it |
| Unit behind a field | The unit after a number field in a tile never wraps; the field gives way first (`flex: 0 1000 9em`, minimum `5.5em`), a very long unit ends with "…" and stands whole in `title` (0.17.1, finding 45). A duration has no unit behind a field since 0.17.3: it shows its words ("168 h"), which wrap like a chip, and opens its fields (see "Durations") | `FillValue` |
| Durations | One field per part, as in the flow editor (0.17.3, Fund 76, owner 21.12.: „warum können wir in homeace kein einheitliches format anzeigen, damit der user gar nicht erst rätseln muss ?“): hours, minutes, seconds, days and milliseconds where HA's editor has them, before / after or + / − where the value may be negative (`DurationFields`). Never a free text like "h:mm:ss", whose reading nobody can see ("00:05" is five minutes for HA). Where the fields do not fit (a blueprint tile), the duration stands in words like a chip in the flow ("1 h 30 min") and a click opens the same window as there. What HA stores keeps its form; looking changes nothing. A formula or a value the fields cannot hold exactly stays the text it is; in a blueprint tile a formula is a button that opens the formula window (0.18). Places: the flow's chips, blueprint tiles (filling in, values of an entry, an own blueprint's default), a timer's settings (tab and "Neuer Helfer"). Not durations, on purpose: a number with a unit of time (a blueprint's `number` with `s`, HA stores a number), the fixed choices of a battery rule, times of day. Guard: `components/__tests__/durationInputs.spec.ts` (no clock as placeholder, no "hh:mm" in a text, no parser for typed durations, a helper's duration is of kind `duration`); click cases 144 and 145 | `DurationFields`, `ChipEditorPopover`, `FillDuration`, `TimerDurationField`, `utils/flow/duration.ts` |
| Jump to a place | A click that points at a place (a blueprint tile's corner symbol "Zur Stelle" → its first place in the flow, every time; the click on the tile itself only marks and never scrolls; a place → its tile, ▲ ▼ in a tile's window, "Zur Stelle" from the share page) brings it fully into view in the middle of the free area of the box that scrolls, smoothly; a place taller than the box starts at the top (0.17.0, Fund 25, owner 15.12.). One helper does it (`scrollToPlace`: only the nearest box that really scrolls moves, never one that merely clips; a fixed head is named by `scroll-padding` on the box). What the jump needs open opens first, for the view only (folded steps around the place, see [../features/flow-editor.md](../features/flow-editor.md#folding-and-descriptions-0170-funde-16-and-17)), and stays open until the user folds it or leaves the page (row "Opened by the app"). Not the same task, so `scrollIntoView({ block: "nearest" })` stays: something new that just landed (a dropped block, a moved tile, a new step) is only brought into view, as little as it takes; a drop on a tile brings nothing into view, the tile itself flashes (0.17.0, Fund 36) | `utils/scrollToPlace.ts`, `useRecipeShow`, `useFlowSection` (`openAround`) |
| Opened by the app | **The app opens things, it never folds them by itself** (0.17.1, Fund 46, owner 19.12.: the fold after "Zurück zur Liste" "unterbricht den Flow"). What it opened to show something (a jump, a run on the flow) stays open when that something ends, until the user folds it or leaves the page; what the user folds stays folded until a new jump or run asks for it. Nothing of it is kept, the next time it is folded as the user had it. A new place that opens something follows this | `flowFoldsStore` (`openForView`, `endView`), `useDetailLeaving` |
| Learn from the device | While a choice menu of what a device sends is open, what it sends now appears as a new choice at once, marked "Gerade gekommen" (0.17.0, new pattern, owner 14.12., Fund 18). A line in the menu invites it ("Fehlt eine Taste? Drück sie jetzt …"; "Taste" only where the value is a button, else neutral) and says honestly that what already listens to the device reacts as always. The menu never closes or jumps by it, and "Wert selbst eintragen" stays for a value never seen. First use: the value menu of event entities in the flow; second (Fund 29): the value window of a condition on such a value ("Attribut button ist …"), where the values are suggestions to click, a new one with "Gerade gekommen" on its chip, the same two lines above and below them | `useEventValueMenu`, `eventValuesStore`, `useFlowPopover` (live options), `useEntityMenu`, `useEventValueSuggestions`, `ChipEditorSuggestions` |
| Administrators only (inside HA) | Like the login page (0.18): the top bar with only the name and the language, one card with a title and one sentence, no button. No administrator: "HomeAce Studio ist nur für Administratoren von Home Assistant."; HA does not answer: "Home Assistant antwortet gerade nicht.", which goes on by itself. While working only the place of the connection status says "Wartet auf Home Assistant" | `EntryPage` (shared with the login), `AdminPage`, `stores/adminStore.ts`, [../architecture.md](../architecture.md#administrators-only) |
| Login (HomeAce's own container) | Only in HomeAce's own container, never inside HA (0.18, new pattern, owner 15.12. on dummy v93): instead of the three columns a page of its own, the top bar with only the name and the language (no gear, no connection status), one card "Anmelden" with the button "Mit Home Assistant anmelden" (HA's own page in the same tab, then back). Why it shows is one line above the button in the look of `MissingNote` (warning colour for problems: no admin, HA refused, too many tries; neutral for: too long or another tab, expired, logged out; nothing on the first visit), gone with the click. While working, the place of the connection status says "Abgemeldet · Neu anmelden" (HA's page in a new window, the work stays) or "Wartet auf Home Assistant" (no button, the reason as a tooltip like the skipped-message note); when HA refuses HomeAce's own `HA_TOKEN` it says "Keine Verbindung", and a strip in the place of "Home Assistant ist gerade nicht erreichbar." names the token, without a button; writes in that time get the app's error message at the bottom. Logging out sits in Settings → "Über", asks the app's "Ungespeicherte Änderungen" first (`useUnsavedWork`, the same check as closing the tab) | `LoginPage` in `EntryPage`, `AppTopBar`, `SettingsAboutTab`, `stores/authStore.ts`, [../features/docker-login.md](../features/docker-login.md) |

## Rules

- A button that waits for an answer gets `:aria-busy="isBusy"` next to `:disabled` (`styles/busy.css`
  draws the spinner, decision "Lade-Anzeigen"). Only the clicked button spins; Cancel and Back are only
  locked. When several buttons share one action helper, mark the work with `useBusyStore().track(key, …)`
  and let each button ask `isBusy(key)`. Switches show their new position at once and get only
  `disabled`; fields that save themselves get a `SaveStatusMark`. A main button that only goes to the
  next step says `aria-busy="false"`; `styles/__tests__/busyButtons.spec.ts` fails otherwise.
- Required fields (owner 2026-12-03, patch 0.15.7) work the same in every form, through
  `composables/forms/useRequiredFields.ts` and `components/common/MissingNote.vue`:
  - the name gets "*" like in Home Assistant (`.field-label--required`, plus `aria-required`; in a
    `FormField` both come from `isRequired`, and the input in its slot keeps the form's own ref for
    the cursor and the frame);
  - "Anlegen" / "In HA speichern" stays clickable but looks dimmed (`.btn--dimmed` and
    `aria-disabled`, never `disabled`) while one is empty or a value is wrong;
  - a click then saves nothing: every empty required field gets the warning frame (`.is-missing`,
    `var(--warn)` like an empty required value in the flow, plus `aria-invalid`), the cursor goes
    into the first one, and "Noch offen: Name, Optionen" stands next to the button;
  - the frame and the note go with the input; a wrong value (not empty) keeps its own text at the
    field and says only "Erst die markierte Einstellung korrigieren" next to the button.
  `SaveFooter` takes it as `isIncomplete` / `openLabels` (the handler calls `check()`) and
  `blockedBy`; dialogs put `MissingNote` first in their buttons. Used by: new automation, script or
  scene, new helper and helper settings (min and max of a number, the options of a selection), group
  helpers (name and "Art der Gruppe" of a new one, "Typ" of a sensor group: `useGroupRequiredFields`), new
  and renamed folder, area, entity ID, label, battery notification, sorting rule. Not required: an
  entry's own name (empty means Home Assistant's default name). "Nothing changed" stays a real
  `disabled`. Any other button that cannot act and has a reason works the same way (Fund 19,
  Consistency row "A button that cannot act now"). Tests: `useRequiredFields.spec.ts`,
  `SaveFooter.spec.ts`, `NewHelperDialog.spec.ts`, `useBlockedReason.spec.ts`.
- Anything unsaved (`useUnsavedWork`) makes the browser ask before closing the tab (`beforeunload` in `useStudioWindowEvents`).
- Detail handlers run only while an entry is open. They are wrapped in `onSelected(...)` (StudioDetail).
- Technical details (entity IDs, domains, API keys, the category name HA stores for a folder) are
  hidden unless `settings.isTechnicalDetailsVisible` is on. Pass the flag down; don't read the store in
  leaf components. One exception (0.17.3): the entity ID of a name that two active entities share shows
  always, in the same place (Consistency, "Same name twice").
- Every popup closes in at least two ways by mouse or finger, plus Escape. Clicking outside alone is
  no real way when little free space is around it. Panels with a title line (entity menu `QuickMenu`,
  `ChipEditorPopover`, scene `SceneDevicePicker`, `WhatsNewMenu`) get the X `PopoverClose` at its right;
  pickers that change something get "Fertig" or "Abbrechen" instead (labels, icons). Small dropdowns
  ("Neu", "DE ▾", the filter menu) close again with their own button.
  **A dialog whose action runs cannot be left** (Fund 124): where "Abbrechen" is greyed, Escape and a
  click beside do nothing too. `DialogFrame` gets it with `isBusy`; a new dialog with a waiting state
  passes it (`components/__tests__/busyDialogs.spec.ts`).
  **A dialog's backdrop closes it only when the press began on the backdrop too** (0.17.0, Fund 34: marking text in a
  field and letting go beside the dialog closed it and lost the work): `useBackdropClose` on the backdrop of every dialog
  and window (`DialogFrame`, `VersionDialogFrame`, `SettingsWindow`, `EntitySortingWindow`, the sheet of the sorting
  suggestions); popovers and menus use `onClickOutside` of VueUse, which already ignores a press that began inside.
  The robot presses in a field and lets go outside (`pruefen`, case 100).
- Choices use `components/common/SelectField.vue`, never a native `<select>` (decision 2026-11-29):
  a button with the chosen label and a list in the app's colours, ↑↓ Home End, Enter or Space, a
  typed letter jumps, Escape closes only the list (never the dialog around it). `class`, `id` and
  `aria-*` go to the button, so `.field-input` and call-site classes style it like the old select.
  Near the bottom of a window or a scrolling area it opens upwards (`useOpensUp`). A choice may carry a grey
  `hint` at its right (the value an attribute has right now), fainter for "nothing right now"
  (`isHintFaint`). On touch screens (`pointer: coarse`) it renders the native picker. Folders use
  `FolderPathField`, two to four fixed choices `SegmentedControl`. Tests:
  `components/common/__tests__/SelectField.spec.ts` (jsdom). A click anywhere in its open list keeps
  the focus on the button, so Escape still reaches the list.
- **Pickers above a dialog (0.17-Fund 7).** The suggestion list and the folder tree of a
  `FolderPathField` sit fixed in the window above the dialog (`position: fixed`, `z-index` 130,
  placed from the field's box: below when they fit, else on the side with more room, never past the
  window edges), as `EntityPickButton` and `SceneDevicePicker` do, so a small dialog neither cuts
  them off nor gets a scroll bar of its own. Something around scrolling or a window resize closes
  them. Tests: `components/common/__tests__/FolderPathFieldPlace.spec.ts`.
- **A popup at an element follows it and never jumps into the corner** (0.17.0, Fund 35: a tile's window
  went to the top left over the navigation when its tile moved from "Das brauchst du" into the folded
  "Kannst du anschließen"). Panels that stay open while the page changes under them
  (`useAnchoredPlacement`: the window of a recipe tile, `ChipEditorPopover`) follow a new element at
  once, and their element growing or moving among its neighbours. An element without a box (gone from
  the page, or hidden in a folded group) leaves the panel where it was, never at 0,0; the page closes it
  when its thing is gone. A page that draws the element anew elsewhere hangs the panel at the new one
  the same way it opens it (recipe page: `useTileWindow.openWindowAt` opens the folded group, brings
  the tile into view, hangs the window there; `showTileAt` does the same for a tile moved without its
  window, moving the page only when the tile is out of view). The other popups measure their element once when they
  open (the label and icon pickers again for their own field) and so never from a gone one (inventory
  2026-12-17: `QuickMenu`, `EntityPickButton`, `FolderPathField`, `SceneDevicePicker`,
  `ListScopeTabs`, `LabelPicker`, `IconPicker`). Tests: `useAnchoredPlacement.spec.ts`,
  `RecipeViewWindowFollows.spec.ts`; the robot moves a tile with its window open (`pruefen`, case 101).
- **The right-click menu closes only when its anchor really moved** (0.17.3, case 94 of 17.12.: a scroll that began
  before the right click reports itself 13 to 45 ms after it and closed the menu). `QuickMenu` measures its anchor
  when it opens and closes on a scroll only if the anchor is more than 4 px away from there
  (`useCloseWhenAnchorMoves`; an anchor gone from the page counts as moved). Inventory of the other places that
  close on a scroll: `EntityPickButton`, `FolderPathField`, `SceneDevicePicker` open by a click on their own
  button and close on any scroll outside them; not changed (no report, their tests expect the close on any
  scroll); `useCloseWhenFieldScrolls` (label and icon picker) already counts only a scroll that contains its field,
  `useAnchoredPlacement` follows instead of closing. Test: `useCloseWhenAnchorMoves.spec.ts`; the robot: case 123.
- While the folder tree of a `FolderPathField` is open, Escape closes only the tree, wherever the focus
  is (a capture listener on `window`; a click on an empty spot of the tree leaves the focus on the page),
  and the focus goes back to its button (review B4-01). Naming a new folder in the tree is the
  exception: there Escape only drops the name.
- **A new folder while choosing one (0.17-Fund 3).** The tree of every `FolderPathField` offers it two
  ways: a search that names no folder (case ignored) shows "„…“ als neuen Ordner nehmen" (Enter takes
  it when it is the only row; "/" goes deeper), and the "+" of a folder (on hover, text as in the
  navigation) names a subfolder right in the tree with `InlineNameInput`, as renaming does. No
  dialog over the tree. Either only sets the path; the field marks a path no folder has "neu", and HA
  gets the folder when the form saves, so Cancel leaves nothing. Placeholder targets ("{Bereich}") get
  no mark. The same tree in the sorting suggestions (`SortingFolderPick`) has no button of its own
  any more (owner 08.12.: its old "Neuer Ordner …" went); `FolderTreePanel` has no footer. Tests:
  `components/common/__tests__/FolderTreePanel.spec.ts`, `SortingFolderPick.spec.ts`.
- **A scrolling grid never clips its own rows** (0.18.0, Fund 200: the version compare showed 400 of 1140 px and did
  not scroll). In a grid with `overflow: auto` and a height given from outside, a direct child with an `overflow` of its
  own (even `hidden`, for round corners) may shrink to nothing, so the rest is cut off and there is nothing to scroll.
  Give the grid `grid-auto-rows: max-content` (`VersionDialogFrame`). A grid with only a `max-height` (`DialogFrame`)
  keeps its rows whole; click case 207 checks both.
